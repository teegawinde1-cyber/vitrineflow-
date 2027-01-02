import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ClipboardList, Clock3, LoaderCircle, MessageCircle, RefreshCw, Save } from "lucide-react";
import { supabase } from "../lib/supabase";

type SellerOrder = {
  id: string;
  listing_id: string;
  buyer_id: string | null;
  buyer_name: string | null;
  buyer_phone: string | null;
  amount_xof: number;
  status: "pending" | "accepted" | "paid" | "cancelled" | "refunded";
  created_at: string;
  listings: { title: string } | null;
};

type Filter = "all" | "pending" | "cancelled";

const formatPrice = (value: number) => new Intl.NumberFormat("fr-FR").format(value);
const formatDate = (value: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

export default function SellerOrdersPanel({ sellerId }: { sellerId: string }) {
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [phoneBusy, setPhoneBusy] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    setLoading(true);
    setError("");
    const { data, error: queryError } = await supabase
      .from("orders")
      .select("id,listing_id,buyer_id,amount_xof,status,created_at,listings(title)")
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false });
    const { data: profile, error: profileError } = await supabase.from("profiles").select("phone").eq("id", sellerId).maybeSingle();
    if (!profileError) { setWhatsappPhone(profile?.phone ?? ""); setPhoneDraft(profile?.phone ?? ""); }
    if (queryError) {
      console.error("[VitrineFlow] Erreur de chargement des commandes :", queryError);
      setError("Impossible de charger les commandes reçues. Actualisez la page.");
    } else {
      const baseOrders = data ?? [];
      const guestOrderIds = baseOrders.filter(row => row.buyer_id === null).map(row => row.id);
      let buyerDetails = new Map<string, { buyer_name: string | null; buyer_phone: string | null }>();

      // Fetch guest contact details separately so a problem with the listing relation
      // cannot prevent the seller panel from retrieving the buyer's private details.
      if (guestOrderIds.length > 0) {
        const { data: details, error: detailsError } = await supabase
          .from("orders")
          .select("id,buyer_name,buyer_phone")
          .in("id", guestOrderIds);
        if (detailsError) {
          console.error("[VitrineFlow] Erreur de récupération des coordonnées acheteur :", detailsError);
          setError("Les commandes sont chargées, mais les coordonnées des acheteurs n'ont pas pu être récupérées. Appuyez sur Actualiser.");
        } else {
          buyerDetails = new Map((details ?? []).map(row => [row.id, {
            buyer_name: row.buyer_name ?? null,
            buyer_phone: row.buyer_phone ?? null
          }]));
        }
      }

      setOrders(baseOrders.map(row => {
        const details = buyerDetails.get(row.id);
        return {
          ...row,
          buyer_name: details?.buyer_name ?? null,
          buyer_phone: details?.buyer_phone ?? null,
          amount_xof: Number(row.amount_xof),
          status: row.status as SellerOrder["status"],
          listings: Array.isArray(row.listings) ? row.listings[0] ?? null : row.listings
        };
      }) as SellerOrder[]);
    }
    setLoading(false);
  }, [sellerId]);

  useEffect(() => { void loadOrders(); }, [loadOrders]);

  async function saveWhatsappPhone() {
    if (!supabase) return;
    const normalized = phoneDraft.trim().replace(/[\s().-]/g, "");
    if (!/^\+?[0-9]{8,15}$/.test(normalized)) {
      setError("Saisissez un numéro WhatsApp valide avec l'indicatif du pays, par exemple +22670000000.");
      return;
    }
    setPhoneBusy(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.from("profiles")
      .update({ phone: normalized, updated_at: new Date().toISOString() })
      .eq("id", sellerId);
    if (updateError) setError("Impossible d'enregistrer votre numéro WhatsApp. Réessayez.");
    else { setWhatsappPhone(normalized); setPhoneDraft(normalized); setMessage("Votre numéro WhatsApp est enregistré."); }
    setPhoneBusy(false);
  }

  async function acceptOrder(order: SellerOrder) {
    if (!supabase || order.status !== "pending") return;
    if (!whatsappPhone) { setError("Enregistrez d'abord votre numéro WhatsApp."); return; }
    if (!window.confirm("Accepter cette commande ? Votre numéro WhatsApp sera alors communiqué à l'acheteur.")) return;
    setBusyId(order.id); setError(""); setMessage("");
    const { data: updatedOrder, error: updateError } = await supabase
      .from("orders")
      .update({ status: "accepted", updated_at: new Date().toISOString() })
      .eq("id", order.id).eq("seller_id", sellerId).eq("status", "pending")
      .select("id").maybeSingle();
    if (updateError) setError("Impossible d'accepter cette commande. Réessayez.");
    else if (!updatedOrder) setError("La commande n'est plus en attente. Actualisez la liste.");
    else setMessage("Commande acceptée. L'acheteur peut maintenant voir votre numéro WhatsApp.");
    await loadOrders();
    setBusyId(null);
  }

  const visibleOrders = orders.filter(order => filter === "all" || order.status === filter);
  const pendingCount = orders.filter(order => order.status === "pending").length;
  const statusLabel: Record<SellerOrder["status"], string> = {
    pending: "En attente", accepted: "Acceptée", paid: "Payée", cancelled: "Annulée", refunded: "Remboursée"
  };

  return <section className="seller-orders" aria-labelledby="seller-orders-title">
    <div className="seller-orders-heading">
      <div><span className="eyebrow">SUIVI DES VENTES</span><h2 id="seller-orders-title">Commandes reçues</h2><p>Consultez les demandes envoyées sur vos annonces.</p></div>
      <button className="seller-refresh" type="button" onClick={() => void loadOrders()} disabled={loading || busyId !== null}><RefreshCw size={15}/> Actualiser</button>
    </div>
    <div className="seller-phone-settings"><div><b>Votre numéro WhatsApp</b><span>Il sera partagé avec l’acheteur uniquement après acceptation de sa commande.</span></div><div className="seller-phone-controls"><input type="tel" value={phoneDraft} onChange={event => setPhoneDraft(event.target.value)} placeholder="+226 70 00 00 00" aria-label="Numéro WhatsApp du vendeur"/><button type="button" onClick={() => void saveWhatsappPhone()} disabled={phoneBusy}>{phoneBusy ? <LoaderCircle className="spin" size={15}/> : <Save size={15}/>} Enregistrer</button></div>{whatsappPhone && <small>Numéro enregistré : {whatsappPhone}</small>}</div>
    <div className="seller-order-summary">
      <div><span>Commandes</span><b>{orders.length}</b></div>
      <div><span>En attente</span><b>{pendingCount}</b></div>
    </div>
    <div className="seller-order-filters" aria-label="Filtrer les commandes">
      <button type="button" className={filter === "all" ? "active" : ""} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>Toutes ({orders.length})</button>
      <button type="button" className={filter === "pending" ? "active" : ""} aria-pressed={filter === "pending"} onClick={() => setFilter("pending")}>En attente ({pendingCount})</button>
      <button type="button" className={filter === "cancelled" ? "active" : ""} aria-pressed={filter === "cancelled"} onClick={() => setFilter("cancelled")}>Annulées ({orders.filter(order => order.status === "cancelled").length})</button>
    </div>
    {message && <div className="seller-message" role="status">{message}</div>}
    {error && <div className="seller-error" role="alert"><AlertCircle size={16}/>{error}</div>}
    {loading ? <div className="seller-empty"><LoaderCircle className="spin" size={22}/> Chargement des commandes…</div>
      : visibleOrders.length === 0 ? <div className="seller-empty"><ClipboardList size={28}/><b>{orders.length === 0 ? "Aucune commande reçue" : "Aucun résultat pour ce filtre"}</b><span>{orders.length === 0 ? "Les commandes passées sur vos annonces apparaîtront ici." : "Essayez un autre filtre."}</span></div>
      : <div className="seller-order-list">{visibleOrders.map(order => <article className="seller-order-card" key={order.id}>
        <div className="seller-order-icon"><ClipboardList size={21}/></div>
        <div className="seller-order-main">
          <div className="seller-item-title"><h3>{order.listings?.title ?? "Annonce indisponible"}</h3><span className={`status-pill ${order.status === "paid" ? "published" : order.status === "pending" ? "draft" : "archived"}`}>{statusLabel[order.status]}</span></div>
          <b>{formatPrice(order.amount_xof)} FCFA</b>
          {order.buyer_id === null && (order.buyer_name || order.buyer_phone) && <div className="seller-order-note"><b>Acheteur :</b> {order.buyer_name || "Nom non renseigné"}</div>}
          {order.buyer_id === null && order.buyer_phone && <div className="seller-order-note"><b>WhatsApp :</b> <a href={`https://wa.me/${order.buyer_phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">{order.buyer_phone}</a></div>}
          {order.buyer_phone && <a className="seller-order-whatsapp" href={`https://wa.me/${order.buyer_phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Bonjour ${order.buyer_name || ""}, je vous contacte au sujet de votre commande « ${order.listings?.title ?? "sur VitrineFlow"} ».`.replace(/Bonjour ,/, "Bonjour,"))}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/> Contacter l’acheteur sur WhatsApp</a>}
          {order.buyer_id === null && !order.buyer_name && !order.buyer_phone && <div className="seller-order-note"><AlertCircle size={15}/> Coordonnées de l’acheteur non récupérées. Appuyez sur Actualiser.</div>}
          <small>Réf. {order.id.slice(0, 8).toUpperCase()} · {formatDate(order.created_at)}</small>
        </div>
        {order.status === "pending" && <button className="seller-order-accept" type="button" onClick={() => void acceptOrder(order)} disabled={busyId !== null || !whatsappPhone}>{busyId === order.id ? <LoaderCircle className="spin" size={15}/> : <CheckCircle2 size={15}/>} Accepter la commande</button>}
        {order.status === "accepted" && <span className="seller-order-note"><CheckCircle2 size={15}/> Commande acceptée</span>}
      </article>)}</div>}
    <p className="seller-order-note"><Clock3 size={15}/> Une commande en attente n'est pas une preuve de paiement. Seul le fournisseur officiel pourra confirmer un paiement.</p>
  </section>;
}
