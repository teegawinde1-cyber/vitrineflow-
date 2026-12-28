import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ClipboardList, Clock3, LoaderCircle, RefreshCw, XCircle } from "lucide-react";
import { supabase } from "../lib/supabase";

type SellerOrder = {
  id: string;
  listing_id: string;
  amount_xof: number;
  status: "pending" | "paid" | "cancelled" | "refunded";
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

  const loadOrders = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    setLoading(true);
    setError("");
    const { data, error: queryError } = await supabase
      .from("orders")
      .select("id,listing_id,amount_xof,status,created_at,listings(title)")
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false });
    if (queryError) {
      setError("Impossible de charger les commandes reçues.");
    } else {
      setOrders((data ?? []).map(row => ({
        ...row,
        amount_xof: Number(row.amount_xof),
        status: row.status as SellerOrder["status"],
        listings: Array.isArray(row.listings) ? row.listings[0] ?? null : row.listings
      })) as SellerOrder[]);
    }
    setLoading(false);
  }, [sellerId]);

  useEffect(() => { void loadOrders(); }, [loadOrders]);

  async function cancelOrder(order: SellerOrder) {
    if (!supabase || order.status !== "pending") return;
    const confirmed = window.confirm("Annuler cette commande ? Cette action ne peut pas être annulée depuis cet espace.");
    if (!confirmed) return;
    setBusyId(order.id);
    setError("");
    setMessage("");
    const { data: updatedOrder, error: updateError } = await supabase
      .from("orders")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("seller_id", sellerId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (updateError) {
      setError("Cette commande n'a pas pu être annulée. Elle a peut-être déjà changé de statut.");
    } else if (!updatedOrder) {
      setError("La commande n'est plus en attente. Actualisez la liste pour voir son statut actuel.");
    } else {
      setMessage("Commande annulée.");
    }
    await loadOrders();
    setBusyId(null);
  }

  const visibleOrders = orders.filter(order => filter === "all" || order.status === filter);
  const pendingCount = orders.filter(order => order.status === "pending").length;
  const statusLabel: Record<SellerOrder["status"], string> = {
    pending: "En attente", paid: "Payée", cancelled: "Annulée", refunded: "Remboursée"
  };

  return <section className="seller-orders" aria-labelledby="seller-orders-title">
    <div className="seller-orders-heading">
      <div><span className="eyebrow">SUIVI DES VENTES</span><h2 id="seller-orders-title">Commandes reçues</h2><p>Consultez les demandes envoyées sur vos annonces.</p></div>
      <button className="seller-refresh" type="button" onClick={() => void loadOrders()} disabled={loading || busyId !== null}><RefreshCw size={15}/> Actualiser</button>
    </div>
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
          <small>Réf. {order.id.slice(0, 8).toUpperCase()} · {formatDate(order.created_at)}</small>
        </div>
        {order.status === "pending" && <button className="seller-order-cancel" type="button" onClick={() => void cancelOrder(order)} disabled={busyId !== null}>{busyId === order.id ? <LoaderCircle className="spin" size={15}/> : <XCircle size={15}/>} Annuler</button>}
      </article>)}</div>}
    <p className="seller-order-note"><Clock3 size={15}/> Une commande en attente n'est pas une preuve de paiement. Seul le fournisseur officiel pourra confirmer un paiement.</p>
  </section>;
}
