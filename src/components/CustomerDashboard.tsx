import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { ArrowLeft, ClipboardList, Clock3, LoaderCircle, PackageCheck, XCircle } from "lucide-react";
import { supabase } from "../lib/supabase";

type CustomerOrder = {
  id: string;
  listing_id: string;
  amount_xof: number;
  status: "pending" | "accepted" | "paid" | "cancelled" | "refunded";
  seller_phone: string | null;
  created_at: string;
  listings: { title: string; description: string } | null;
};

const formatPrice = (value: number) => new Intl.NumberFormat("fr-FR").format(value);

export default function CustomerDashboard({ user, onBack }: { user: User; onBack: () => void }) {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function loadOrders() {
      if (!supabase) { setLoading(false); return; }
      const { data, error: queryError } = await supabase
        .from("orders")
        .select("id,listing_id,seller_id,amount_xof,status,created_at,listings(title,description)")
        .eq("buyer_id", user.id)
        .order("created_at", { ascending: false });
      if (!active) return;
      if (queryError) setError("Impossible de charger vos commandes.");
      else {
        const rows = data ?? [];
        const visibleSellerIds = [...new Set(rows.filter(row => row.status === "accepted" || row.status === "paid").map(row => row.seller_id))];
        const { data: profiles } = visibleSellerIds.length ? await supabase.from("profiles").select("id,phone").in("id", visibleSellerIds) : { data: [] };
        const phoneBySeller = new Map((profiles ?? []).map(profile => [profile.id, profile.phone]));
        setOrders(rows.map(row => ({
        ...row, seller_phone: phoneBySeller.get(row.seller_id) ?? null, amount_xof: Number(row.amount_xof),
        status: row.status as CustomerOrder["status"],
        listings: Array.isArray(row.listings) ? row.listings[0] ?? null : row.listings
      })) as CustomerOrder[]);
      }
      setLoading(false);
    }
    void loadOrders();
    return () => { active = false; };
  }, [user.id]);

  async function cancelOrder(order: CustomerOrder) {
    if (!supabase || order.status !== "pending") return;
    if (!window.confirm("Voulez-vous vraiment annuler cette commande ? Cette action est définitive.")) return;
    setBusyId(order.id);
    setError("");
    setMessage("");
    try {
      const { data, error: updateError } = await supabase
        .from("orders")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", order.id)
        .eq("buyer_id", user.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

      if (updateError) {
        setError("Impossible d'annuler cette commande. Vérifiez votre connexion, puis réessayez.");
      } else if (!data) {
        setError("Cette commande n'est plus en attente. Actualisez la page pour voir son statut.");
      } else {
        setOrders(current => current.map(item => item.id === order.id ? { ...item, status: "cancelled" } : item));
        setMessage("Votre commande a bien été annulée.");
      }
    } catch {
      setError("La connexion a été interrompue. Le statut de la commande n'a pas pu être vérifié. Actualisez la page avant de réessayer.");
    } finally {
      setBusyId(null);
    }
  }

  const statusLabel: Record<CustomerOrder["status"], string> = {
    pending: "En attente", accepted: "Acceptée", paid: "Payée", cancelled: "Annulée", refunded: "Remboursée"
  };

  return <main className="seller-page">
    <header className="seller-topbar">
      <button className="seller-back" type="button" onClick={onBack}><ArrowLeft size={17}/> Retour à la vitrine</button>
      <span className="seller-brand">VitrineFlow <small>ESPACE CLIENT</small></span>
      <span className="seller-email">{user.email}</span>
    </header>
    <section className="seller-content">
      <div className="seller-heading">
        <div><span className="eyebrow">VOTRE ESPACE</span><h1>Mes commandes</h1><p>Retrouvez ici les demandes envoyées aux vendeurs.</p></div>
      </div>
      <div className="customer-payment-note"><Clock3 size={18}/><div><b>Suivi de vos commandes</b><span>Le vendeur doit d'abord accepter votre commande pour vous communiquer son numéro WhatsApp. Aucun paiement n'est prélevé ni confirmé tant que l'intégration officielle du fournisseur n'est pas activée.</span></div></div>
      {message && <div className="seller-message" role="status">{message}</div>}
      {error && <div className="seller-error" role="alert">{error}</div>}
      {loading ? <div className="seller-empty"><LoaderCircle className="spin" size={22}/> Chargement de vos commandes…</div> : orders.length === 0 ? <div className="seller-empty"><ClipboardList size={30}/><b>Vous n'avez pas encore de commande</b><span>Les commandes passées depuis les annonces apparaîtront ici.</span></div> : <div className="seller-list">
        {orders.map(order => <article className="seller-item" key={order.id}>
          <div className="seller-thumb"><PackageCheck size={25}/></div>
          <div className="seller-item-main"><div className="seller-item-title"><h3>{order.listings?.title ?? "Annonce indisponible"}</h3><span className={`status-pill ${order.status === "paid" ? "published" : order.status === "pending" ? "draft" : "archived"}`}>{statusLabel[order.status]}</span></div><p>{order.listings?.description ?? "Les détails de cette annonce ne sont plus disponibles."}</p><b>{formatPrice(order.amount_xof)} FCFA</b><small>Commande du {new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(order.created_at))}</small></div>
          {(order.status === "accepted" || order.status === "paid") && <div className="customer-seller-contact"><b>Le vendeur a accepté votre commande.</b>{order.seller_phone ? <><span>WhatsApp du vendeur : {order.seller_phone}</span><a href={`https://wa.me/${order.seller_phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">Contacter sur WhatsApp</a></> : <span>Le vendeur n’a pas encore renseigné son numéro WhatsApp.</span>}</div>}
          {order.status === "pending" && <button className="seller-order-cancel" type="button" onClick={() => void cancelOrder(order)} disabled={busyId !== null}>{busyId === order.id ? <LoaderCircle className="spin" size={15}/> : <XCircle size={15}/>} Annuler ma commande</button>}
        </article>)}
      </div>}
    </section>
  </main>;
}
