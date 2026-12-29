
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { User } from "@supabase/supabase-js";
import { ArrowRight, Search, ShieldCheck, Store, ShoppingBag, UserRound, LogOut, X, Grid2X2, List } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import SellerDashboard from "./components/SellerDashboard";
import CustomerDashboard from "./components/CustomerDashboard";

type Listing = { id: string; owner_id: string; title: string; description: string; price_xof: number; created_at: string; images: string[]; video_url: string | null };
type AuthMode = "signin" | "signup";

const getAuthRedirectUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).toString();

export default function App() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Listing | null>(null);
  const [error, setError] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [sellerOpen, setSellerOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");
  const [orderError, setOrderError] = useState("");
  const [orderingId, setOrderingId] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [authError, setAuthError] = useState("");

  const [listingView, setListingView] = useState<"grid" | "list">(() => {
    try { return localStorage.getItem("vitrineflow-listing-view") === "list" ? "list" : "grid"; }
    catch { return "grid"; }
  });

  useEffect(() => {
    const preference = window.matchMedia("(prefers-color-scheme: dark)");
    const applySystemTheme = () => {
      document.documentElement.dataset.theme = preference.matches ? "dark" : "light";
    };
    applySystemTheme();
    preference.addEventListener("change", applySystemTheme);
    return () => preference.removeEventListener("change", applySystemTheme);
  }, []);

  useEffect(() => {
    try { localStorage.setItem("vitrineflow-listing-view", listingView); } catch { /* stockage indisponible */ }
  }, [listingView]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => { if (active) setUser(data.session?.user ?? null); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) { setLoading(false); return; }
      const { data, error: queryError } = await supabase.from("listings").select("id,owner_id,title,description,price_xof,created_at").eq("status", "published").order("created_at", { ascending: false }).limit(24);
      if (!active) return;
      if (queryError) setError("Impossible de charger les annonces pour le moment.");
      else {
        const rows = data ?? [];
        const ids = rows.map(row => row.id);
        let imageMap = new Map<string, string[]>();
        if (ids.length) {
          const { data: imageRows } = await supabase.from("listing_images").select("listing_id,storage_path").in("listing_id", ids).order("position", { ascending: true });
          const signed = await Promise.all((imageRows ?? []).map(async image => {
            const { data: signedData } = await supabase!.storage.from("listing-images").createSignedUrl(image.storage_path, 3600);
            return { listing_id: image.listing_id, url: signedData?.signedUrl ?? "" };
          }));
          imageMap = new Map<string, string[]>();
          for (const image of signed) imageMap.set(image.listing_id, [...(imageMap.get(image.listing_id) ?? []), image.url].filter(Boolean));
        }
        const { data: videoRows } = ids.length ? await supabase
          .from("listing_videos")
          .select("listing_id,storage_path")
          .in("listing_id", ids) : { data: [] };
        const signedVideos = await Promise.all((videoRows ?? []).map(async video => {
          const { data: signedData } = await supabase!.storage.from("listing-videos").createSignedUrl(video.storage_path, 3600);
          return { listing_id: video.listing_id, url: signedData?.signedUrl ?? "" };
        }));
        const videoMap = new Map(signedVideos.map(video => [video.listing_id, video.url]));
        if (!active) return;
        setListings(rows.map(row => ({
          ...row, price_xof: Number(row.price_xof), images: imageMap.get(row.id) ?? [],
          video_url: videoMap.get(row.id) || null
        })) as Listing[]);
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setAuthOpen(false); setSelected(null); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function openAuth(mode: AuthMode) { setAuthMode(mode); setAuthMessage(""); setAuthError(""); setAuthOpen(true); }

  async function signInWithGoogle() {
    if (!supabase) return;
    setAuthBusy(true); setAuthError(""); setAuthMessage("");
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: getAuthRedirectUrl() }
      });
      if (oauthError) throw oauthError;
    } catch (cause) {
      setAuthError(cause instanceof Error ? cause.message : "La connexion Google a échoué. Réessayez.");
      setAuthBusy(false);
    }
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setAuthBusy(true); setAuthError(""); setAuthMessage("");
    try {
      if (authMode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: displayName.trim(), phone: phone.trim() },
            emailRedirectTo: getAuthRedirectUrl()
          }
        });
        if (signUpError) throw signUpError;
        if (data.session) { setAuthMessage("Votre compte est créé et vous êtes connecté."); setAuthOpen(false); }
        else setAuthMessage("Compte créé. Consultez votre boîte mail pour confirmer votre adresse avant de vous connecter.");
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) throw signInError;
        setAuthOpen(false);
      }
      setPassword("");
    } catch (cause) {
      setAuthError(cause instanceof Error ? cause.message : "Une erreur est survenue. Réessayez.");
    } finally { setAuthBusy(false); }
  }

  async function createOrder(item: Listing) {
    if (!user || !supabase) { openAuth("signin"); return; }
    if (item.owner_id === user.id || item.price_xof <= 0) return;
    const confirmed = window.confirm("Créer une commande pour « " + item.title + " » au prix de " + new Intl.NumberFormat("fr-FR").format(item.price_xof) + " FCFA ?\n\nLa commande sera enregistrée en attente. Aucun paiement ne sera prélevé pour le moment.");
    if (!confirmed) return;
    setOrderError(""); setOrderMessage(""); setOrderingId(item.id);
    try {
      const { error: insertError } = await supabase.from("orders").insert({
        listing_id: item.id, buyer_id: user.id, seller_id: item.owner_id,
        amount_xof: item.price_xof, currency: "XOF", status: "pending"
      });
      if (insertError) setOrderError("Impossible de créer la commande. Vérifiez la disponibilité de cette annonce.");
      else setOrderMessage("Votre commande est enregistrée. Le vendeur doit maintenant l'accepter.");
    } catch {
      setOrderError("Connexion interrompue. Vérifiez votre espace client avant de réessayer.");
    } finally { setOrderingId(null); }
  }

  async function signOut() {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setAuthError("La déconnexion a échoué. Réessayez.");
    else setAuthMessage("Vous êtes déconnecté.");
  }

  const mobileAccountNav = user ? createPortal(
    <nav className="mobile-account-nav" aria-label="Navigation du compte">
      <button className="nav-cta" type="button" onClick={() => { setSellerOpen(false); setCustomerOpen(true); }}><ShoppingBag size={18}/><span>Mes commandes</span></button>
      <button className="nav-cta" type="button" onClick={() => { setCustomerOpen(false); setSellerOpen(true); }}><Store size={18}/><span>Espace vendeur</span></button>
      <button className="nav-cta" type="button" onClick={() => void signOut()}><LogOut size={18}/><span>Quitter</span></button>
    </nav>,
    document.body
  ) : null;

  if (sellerOpen && user) return <>{<SellerDashboard user={user} onBack={() => setSellerOpen(false)} />}{mobileAccountNav}</>;
  if (customerOpen && user) return <>{<CustomerDashboard user={user} onBack={() => setCustomerOpen(false)} />}{mobileAccountNav}</>;

  return <main>
    <header className="topbar">
      <a className="brand" href={import.meta.env.BASE_URL} aria-label="VitrineFlow accueil"><span className="brand-mark">V</span> VitrineFlow</a>
      <nav><a href="#annonces">Explorer</a><a href="#securite">Sécurité</a></nav>
      <div className={user ? "account-actions signed-in" : "account-actions"}>
        {user ? <>
          <span className="user-label"><UserRound size={15}/> {user.user_metadata?.display_name || user.email}</span>
          <div className="signed-in-actions">
            <button className="nav-cta" type="button" onClick={() => setCustomerOpen(true)}><ShoppingBag size={15}/> Mes commandes</button>
            <button className="nav-cta" type="button" onClick={() => setSellerOpen(true)}><Store size={15}/> Espace vendeur</button>
            <button className="nav-cta" type="button" onClick={() => void signOut()}><LogOut size={15}/> Quitter</button>
          </div>
        </> : <><button className="login-link" type="button" onClick={() => openAuth("signin")}>Connexion</button><button className="nav-cta" type="button" onClick={() => openAuth("signup")}>Créer un compte <ArrowRight size={16}/></button></>}
      </div>
    </header>
    {mobileAccountNav}
    {authMessage && <div className="auth-toast" role="status">{authMessage}</div>}
    {authError && !authOpen && <div className="auth-toast error" role="alert">{authError}</div>}
    {orderMessage && <div className="auth-toast" role="status">{orderMessage}</div>}
    {orderError && <div className="auth-toast error" role="alert">{orderError}</div>}
    <section className="hero">
      <div className="hero-copy">
        <span className="eyebrow"><span className="live-dot"/> LE MARCHÉ LOCAL, EN TOUTE CONFIANCE</span>
        <h1>Les bonnes affaires<br/><em>commencent ici.</em></h1>
        <p>Achetez et vendez des produits et services près de chez vous, simplement et en francs CFA.</p>
        <a className="primary" href="#annonces">Explorer les annonces <ArrowRight size={18}/></a>
        <div className="trustline"><ShieldCheck size={17}/> Des comptes et des transactions protégés</div>
      </div>
    </section>
    <section className="listings-section" id="annonces">
      <div className="section-heading"><div><span className="eyebrow">À DÉCOUVRIR</span><h2>Les annonces récentes</h2></div><div className="listing-toolbar"><span className="section-note"><Search size={16}/> Explorez les offres locales</span><div className="view-switch" role="group" aria-label="Mode d'affichage des annonces"><button type="button" className={listingView === "grid" ? "active" : ""} onClick={() => setListingView("grid")} aria-label="Afficher les annonces en grille" aria-pressed={listingView === "grid"}><Grid2X2 size={16}/> Grille</button><button type="button" className={listingView === "list" ? "active" : ""} onClick={() => setListingView("list")} aria-label="Afficher les annonces en liste" aria-pressed={listingView === "list"}><List size={17}/> Liste</button></div></div></div>
      {!isSupabaseConfigured && <div className="notice">La connexion à Supabase n'est pas encore configurée. Ajoutez les variables d'environnement pour afficher les annonces.</div>}
      {error && <div className="notice">{error}</div>}
      {loading ? <div className="listing-grid" role="status" aria-label="Chargement des annonces">{[0, 1, 2].map(n => <div className="skeleton" key={n}/>)}</div> : listings.length ? <div className={`listing-grid ${listingView === "list" ? "list-view" : ""}`}>{listings.map(item => <article className="listing" key={item.id}><button type="button" className="listing-icon" onClick={() => setSelected(item)} aria-label={`Voir ${item.title}`}>{item.images[0] ? <img src={item.images[0]} alt={item.title} loading="lazy"/> : <Store size={34}/>}</button><div className="listing-copy"><h3>{item.title}</h3><p>{item.description}</p><b>{new Intl.NumberFormat("fr-FR").format(item.price_xof)} FCFA</b><button type="button" className="details-link" onClick={() => setSelected(item)}>{item.video_url ? "Voir les détails et la vidéo" : "Voir les détails"}</button>{user?.id === item.owner_id ? <span className="own-listing-label">Votre annonce</span> : <button className="order-cta" type="button" onClick={() => void createOrder(item)} disabled={orderingId === item.id || item.price_xof <= 0}>{item.price_xof <= 0 ? "Prix non disponible" : orderingId === item.id ? "Enregistrement…" : user ? "Commander" : "Se connecter pour commander"} <ArrowRight size={14}/></button>}</div></article>)}</div> : <div className="empty"><ShoppingBag size={30}/><b>Aucune annonce publiée pour le moment</b><span>Les nouvelles offres apparaîtront ici.</span></div>}
    </section>
    <section className="security" id="securite"><ShieldCheck size={30}/><div><h2>La confiance avant tout.</h2><p>Les paiements ne seront confirmés qu'après validation côté serveur par le fournisseur officiel. Une capture d'écran ou un SMS transféré ne suffira jamais.</p></div></section>
    <footer>© {new Date().getFullYear()} VitrineFlow · Burkina Faso <span>Une marketplace pensée pour tous.</span></footer>
    {selected && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelected(null); }}>
      <section className="auth-modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title">
        <button className="modal-close" type="button" aria-label="Fermer" autoFocus onClick={() => setSelected(null)}><X size={20}/></button>
        <div className="detail-gallery">{selected.images.map((url, index) => <img key={url} src={url} alt={`${selected.title}, photo ${index + 1}`}/>)}</div>
        <h2 id="detail-title">{selected.title}</h2>
        <b className="detail-price">{new Intl.NumberFormat("fr-FR").format(selected.price_xof)} FCFA</b>
        {selected.video_url && <video className="listing-video" src={selected.video_url} controls preload="metadata" playsInline aria-label={`Vidéo de ${selected.title}`} />}
        <p className="description">{selected.description}</p>
        {user?.id === selected.owner_id ? <span className="own-listing-label">Votre annonce</span> : <button className="order-cta" type="button" disabled={orderingId === selected.id || selected.price_xof <= 0} onClick={() => { const item = selected; setSelected(null); void createOrder(item); }}>{selected.price_xof <= 0 ? "Prix non disponible" : user ? "Commander" : "Se connecter pour commander"}</button>}
      </section>
    </div>}
    {authOpen && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setAuthOpen(false); }}>
      <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="modal-close" type="button" aria-label="Fermer" onClick={() => setAuthOpen(false)}><X size={20}/></button>
        <span className="eyebrow">VITRINEFLOW</span><h2 id="auth-title">{authMode === "signup" ? "Créer votre compte" : "Ravi de vous revoir"}</h2>
        <p>{authMode === "signup" ? "Rejoignez la marketplace locale." : "Connectez-vous pour retrouver votre espace."}</p>
        <button className="google-auth-button" type="button" onClick={() => void signInWithGoogle()} disabled={authBusy || !isSupabaseConfigured}><span className="google-g">G</span> Continuer avec Google</button>
        <div className="auth-divider"><span>ou avec votre adresse e-mail</span></div>
        <form onSubmit={submitAuth}>
          {authMode === "signup" && <><label>Nom affiché<input autoComplete="name" required minLength={2} maxLength={120} value={displayName} onChange={event => setDisplayName(event.target.value)} placeholder="Votre nom"/></label><label>Numéro WhatsApp<input type="tel" autoComplete="tel" required minLength={8} maxLength={24} value={phone} onChange={event => setPhone(event.target.value)} placeholder="+226 70 00 00 00"/><small>Indiquez votre numéro avec l’indicatif du pays. Il sera communiqué à l’acheteur uniquement après acceptation de sa commande.</small></label></>}
          <label>Adresse e-mail<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="nom@exemple.com"/></label>
          <label>Mot de passe<input type="password" autoComplete={authMode === "signup" ? "new-password" : "current-password"} required minLength={8} value={password} onChange={event => setPassword(event.target.value)} placeholder="8 caractères minimum"/></label>
          {authError && <div className="form-error" role="alert">{authError}</div>}
          {authMessage && <div className="form-success" role="status">{authMessage}</div>}
          <button className="primary auth-submit" type="submit" disabled={authBusy || !isSupabaseConfigured}>{authBusy ? "Patientez…" : authMode === "signup" ? "Créer mon compte" : "Me connecter"} <ArrowRight size={17}/></button>
        </form>
        {!isSupabaseConfigured && <div className="form-error">Supabase n'est pas encore configuré sur cet environnement.</div>}
        <div className="auth-switch">{authMode === "signup" ? "Vous avez déjà un compte ?" : "Pas encore de compte ?"} <button type="button" onClick={() => { setAuthMode(authMode === "signup" ? "signin" : "signup"); setAuthError(""); setAuthMessage(""); }}>{authMode === "signup" ? "Se connecter" : "Créer un compte"}</button></div>
      </section>
    </div>}
  </main>;
}
