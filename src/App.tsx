
import { useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { ArrowRight, Search, ShieldCheck, Store, ShoppingBag, UserRound, LogOut, X, Sun, Moon, Grid2X2, List } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import SellerDashboard from "./components/SellerDashboard";
import CustomerDashboard from "./components/CustomerDashboard";

type Listing = { id: string; owner_id: string; title: string; description: string; price_xof: number; created_at: string; images: string[]; video_url: string | null; seller_name: string | null };
type AuthMode = "signin" | "signup";

const getAuthRedirectUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).toString();

export default function App() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Listing | null>(null);
  const [error, setError] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<{ display_name: string; business_name: string | null; navigation_display: "personal" | "business" | "both" } | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [sellerOpen, setSellerOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");
  const [orderError, setOrderError] = useState("");
  const [orderingId, setOrderingId] = useState<string | null>(null);
  const [guestOrderItem, setGuestOrderItem] = useState<Listing | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestBusy, setGuestBusy] = useState(false);
  const [guestError, setGuestError] = useState("");
  const [guestCancelLink, setGuestCancelLink] = useState("");
  const [cancelOrderRequest, setCancelOrderRequest] = useState<{ orderId: string; token: string } | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelMessage, setCancelMessage] = useState("");
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [authError, setAuthError] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try { return localStorage.getItem("vitrineflow-theme") === "dark" ? "dark" : "light"; }
    catch { return "light"; }
  });
  const [listingView, setListingView] = useState<"grid" | "list">(() => {
    try { return localStorage.getItem("vitrineflow-listing-view") === "list" ? "list" : "grid"; }
    catch { return "grid"; }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("vitrineflow-theme", theme); } catch { /* stockage indisponible */ }
  }, [theme]);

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
    if (!supabase || !user) { setProfile(null); return; }
    let active = true;
    void supabase.from("profiles")
      .select("display_name,business_name,navigation_display")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => { if (active) setProfile(data ?? null); });
    return () => { active = false; };
  }, [user?.id]);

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
        const ownerIds = [...new Set(rows.map(row => row.owner_id))];
        const { data: sellerProfiles } = ownerIds.length
          ? await supabase.from("seller_public_profiles").select("id,public_name").in("id", ownerIds)
          : { data: [] };
        const sellerNameMap = new Map((sellerProfiles ?? []).map(profile => [profile.id, profile.public_name]));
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
          video_url: videoMap.get(row.id) || null,
          seller_name: sellerNameMap.get(row.owner_id) ?? null
        })) as Listing[]);
      }
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const readGuestCancelLink = () => {
      const match = window.location.hash.match(/^#annuler-commande=([0-9a-f-]{36})\.([a-f0-9]{64})$/i);
      if (match) setCancelOrderRequest({ orderId: match[1], token: match[2] });
    };
    readGuestCancelLink();
    window.addEventListener("hashchange", readGuestCancelLink);
    return () => window.removeEventListener("hashchange", readGuestCancelLink);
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
    if (authMode === "signup" && password.length < 12) {
      setAuthError("Pour créer un compte, choisissez un mot de passe d'au moins 12 caractères.");
      setAuthMessage("");
      return;
    }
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
    if (!supabase) return;
    if (user) {
      if (item.owner_id === user.id || item.price_xof <= 0) return;
      const confirmed = window.confirm("Créer une commande pour « " + item.title + " » au prix de " + new Intl.NumberFormat("fr-FR").format(item.price_xof) + " FCFA ?\\n\\nLa commande sera enregistrée en attente. Aucun paiement ne sera prélevé pour le moment.");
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
      return;
    }
    setGuestError("");
    setGuestCancelLink("");
    setGuestName("");
    setGuestPhone("");
    setGuestOrderItem(item);
  }

  async function submitGuestOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !guestOrderItem) return;
    setGuestBusy(true);
    setGuestError("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("guest-orders", {
        body: { action: "create", listingId: guestOrderItem.id, expectedPrice: guestOrderItem.price_xof, name: guestName.trim(), phone: guestPhone.trim() }
      });
      const result = data as { success?: boolean; orderId?: string; cancellationToken?: string; error?: string } | null;
      if (invokeError || !result?.success || !result.orderId || !result.cancellationToken) {
        setGuestError(result?.error || "Impossible d'enregistrer votre commande. Vérifiez votre connexion et réessayez.");
        return;
      }
      const cancelLink = window.location.origin + import.meta.env.BASE_URL
        + "#annuler-commande=" + result.orderId + "." + result.cancellationToken;
      setGuestCancelLink(cancelLink);
      setOrderMessage("Votre commande est enregistrée. Le vendeur pourra vous contacter sur WhatsApp.");
      setGuestOrderItem(null);
    } catch {
      setGuestError("La connexion a été interrompue. Votre commande n'a pas pu être confirmée. Vérifiez votre espace avant de réessayer.");
    } finally {
      setGuestBusy(false);
    }
  }

  async function cancelGuestOrder() {
    if (!supabase || !cancelOrderRequest) return;
    setCancelBusy(true);
    setCancelMessage("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("guest-orders", {
        body: { action: "cancel", orderId: cancelOrderRequest.orderId, token: cancelOrderRequest.token }
      });
      const result = data as { success?: boolean; error?: string } | null;
      if (invokeError || !result?.success) {
        setCancelMessage(result?.error || "Impossible d'annuler cette commande. Vérifiez votre connexion, puis réessayez.");
        return;
      }
      setOrderMessage("Votre commande sans compte a bien été annulée.");
      setCancelMessage("");
      setCancelOrderRequest(null);
      window.location.hash = "";
    } catch {
      setCancelMessage("La connexion a été interrompue. L'annulation n'a pas pu être confirmée. Vérifiez le statut de la commande avant de réessayer.");
    } finally {
      setCancelBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setAuthError("La déconnexion a échoué. Réessayez.");
    else setAuthMessage("Vous êtes déconnecté.");
  }

  if (sellerOpen && user) return <SellerDashboard user={user} onBack={() => setSellerOpen(false)} onProfileUpdate={next => setProfile(current => current ? { ...current, ...next } : { display_name: String(user.user_metadata?.display_name || ""), ...next })} />;
  if (customerOpen && user) return <CustomerDashboard user={user} onBack={() => setCustomerOpen(false)} />;

  return <main>
    <header className="topbar">
      <a className="brand" href={import.meta.env.BASE_URL} aria-label="VitrineFlow accueil"><span className="brand-mark">V</span> VitrineFlow</a>
      {user && <span className="user-label header-user-label"><UserRound size={15}/> {(() => { const personal = profile?.display_name || String(user.user_metadata?.display_name || user.email || "Mon compte"); const business = profile?.business_name?.trim(); if (business && profile?.navigation_display === "business") return business; if (business && profile?.navigation_display === "both") return `${business} · ${personal}`; return personal; })()}</span>}
      <button className="theme-toggle" type="button" onClick={() => setTheme(current => current === "light" ? "dark" : "light")} aria-label={theme === "light" ? "Activer le mode sombre" : "Activer le mode clair"} title={theme === "light" ? "Mode sombre" : "Mode clair"}>{theme === "light" ? <Moon size={17}/> : <Sun size={17}/>}</button>
      <nav><a href="#annonces">Explorer</a><a href="#securite">Sécurité</a></nav>
      <div className={user ? "account-actions signed-in" : "account-actions"}>
        {user ? <><button className="nav-cta" type="button" onClick={() => setCustomerOpen(true)}>Mes commandes <ShoppingBag size={15}/></button><button className="nav-cta" type="button" onClick={() => setSellerOpen(true)}>Espace vendeur <Store size={15}/></button><button className="nav-cta" type="button" onClick={() => void signOut()}>Quitter <LogOut size={15}/></button></> : <><button className="login-link" type="button" onClick={() => openAuth("signin")}>Connexion</button><button className="nav-cta" type="button" onClick={() => openAuth("signup")}>Créer un compte <ArrowRight size={16}/></button></>}
      </div>
    </header>
    {authMessage && <div className="auth-toast" role="status">{authMessage}</div>}
    {authError && !authOpen && <div className="auth-toast error" role="alert">{authError}</div>}
    {orderMessage && <div className="auth-toast" role="status">{orderMessage}</div>}
    {guestCancelLink && <div className="auth-toast" role="status">Conservez ce lien privé pour annuler votre commande si nécessaire : <a href={guestCancelLink}>Lien sécurisé d’annulation</a></div>}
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
      {loading ? <div className="listing-grid" role="status" aria-label="Chargement des annonces">{[0, 1, 2].map(n => <div className="skeleton" key={n}/>)}</div> : listings.length ? <div className={`listing-grid ${listingView === "list" ? "list-view" : ""}`}>{listings.map(item => <article className="listing" key={item.id}><button type="button" className="listing-icon" onClick={() => setSelected(item)} aria-label={`Voir ${item.title}`}>{item.images[0] ? <img src={item.images[0]} alt={item.title} loading="lazy"/> : <Store size={34}/>}</button><div className="listing-copy"><h3>{item.title}</h3>{item.seller_name && <span className="listing-seller-name">Vendeur : {item.seller_name}</span>}<p>{item.description}</p><b>{new Intl.NumberFormat("fr-FR").format(item.price_xof)} FCFA</b><button type="button" className="details-link" onClick={() => setSelected(item)}>{item.video_url ? "Voir les détails et la vidéo" : "Voir les détails"}</button>{user?.id === item.owner_id ? <span className="own-listing-label">Votre annonce</span> : <button className="order-cta" type="button" onClick={() => void createOrder(item)} disabled={orderingId === item.id || item.price_xof <= 0}>{item.price_xof <= 0 ? "Prix non disponible" : orderingId === item.id ? "Enregistrement…" : user ? "Commander" : "Commander sans compte"} <ArrowRight size={14}/></button>}</div></article>)}</div> : <div className="empty"><ShoppingBag size={30}/><b>Aucune annonce publiée pour le moment</b><span>Les nouvelles offres apparaîtront ici.</span></div>}
    </section>
    <section className="security" id="securite"><ShieldCheck size={30}/><div><h2>La confiance avant tout.</h2><p>Les paiements ne seront confirmés qu'après validation côté serveur par le fournisseur officiel. Une capture d'écran ou un SMS transféré ne suffira jamais.</p></div></section>
    <footer>© {new Date().getFullYear()} VitrineFlow · Burkina Faso <span>Une marketplace pensée pour tous.</span></footer>
    {selected && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelected(null); }}>
      <section className="auth-modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title">
        <button className="modal-close" type="button" aria-label="Fermer" autoFocus onClick={() => setSelected(null)}><X size={20}/></button>
        <div className="detail-gallery">{selected.images.map((url, index) => <img key={url} src={url} alt={`${selected.title}, photo ${index + 1}`}/>)}</div>
        <h2 id="detail-title">{selected.title}</h2>
        {selected.seller_name && <p className="listing-seller-name">Vendeur : {selected.seller_name}</p>}
        <b className="detail-price">{new Intl.NumberFormat("fr-FR").format(selected.price_xof)} FCFA</b>
        {selected.video_url && <video className="listing-video" src={selected.video_url} controls preload="metadata" playsInline aria-label={`Vidéo de ${selected.title}`} />}
        <p className="description">{selected.description}</p>
        {user?.id === selected.owner_id ? <span className="own-listing-label">Votre annonce</span> : <button className="order-cta" type="button" disabled={orderingId === selected.id || selected.price_xof <= 0} onClick={() => { const item = selected; setSelected(null); void createOrder(item); }}>{selected.price_xof <= 0 ? "Prix non disponible" : user ? "Commander" : "Commander sans compte"}</button>}
      </section>
    </div>}
    {guestOrderItem && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !guestBusy) setGuestOrderItem(null); }}>
      <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="guest-order-title">
        <button className="modal-close" type="button" aria-label="Fermer" disabled={guestBusy} onClick={() => setGuestOrderItem(null)}><X size={20}/></button>
        <span className="eyebrow">COMMANDE SANS COMPTE</span>
        <h2 id="guest-order-title">Vos coordonnées</h2>
        <p>Pour « {guestOrderItem.title} » · {new Intl.NumberFormat("fr-FR").format(guestOrderItem.price_xof)} FCFA</p>
        <form onSubmit={submitGuestOrder}>
          <label>Votre nom<input autoComplete="name" required minLength={2} maxLength={120} value={guestName} onChange={event => setGuestName(event.target.value)} placeholder="Votre nom"/></label>
          <label>Votre numéro WhatsApp<input type="tel" autoComplete="tel" required minLength={8} maxLength={20} value={guestPhone} onChange={event => setGuestPhone(event.target.value)} placeholder="70 00 00 00"/><small>Pour un numéro burkinabè, saisissez les 8 chiffres. L’indicatif +226 sera ajouté automatiquement. Le numéro sera visible uniquement par le vendeur de cette commande. Il n’est pas vérifié automatiquement.</small></label>
          {guestError && <div className="form-error" role="alert">{guestError}</div>}
          <button className="primary auth-submit" type="submit" disabled={guestBusy || !isSupabaseConfigured}>{guestBusy ? "Enregistrement…" : "Confirmer la commande"} <ArrowRight size={17}/></button>
        </form>
      </section>
    </div>}
    {cancelOrderRequest && <div className="modal-backdrop" role="presentation">
      <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="guest-cancel-title">
        <span className="eyebrow">GESTION DE COMMANDE</span>
        <h2 id="guest-cancel-title">Annuler cette commande ?</h2>
        <p>Ce lien permet d’annuler uniquement la commande associée, tant qu’elle est encore en attente.</p>
        {cancelMessage && <div className={cancelMessage.startsWith("Votre commande") ? "form-success" : "form-error"} role="status">{cancelMessage}</div>}
        <button className="primary auth-submit" type="button" onClick={() => void cancelGuestOrder()} disabled={cancelBusy}>{cancelBusy ? "Annulation…" : "Confirmer l’annulation"} <ArrowRight size={17}/></button>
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
          <label>Mot de passe<input type="password" autoComplete={authMode === "signup" ? "new-password" : "current-password"} required minLength={authMode === "signup" ? 12 : 8} value={password} onChange={event => setPassword(event.target.value)} placeholder={authMode === "signup" ? "12 caractères minimum" : "Votre mot de passe"}/>{authMode === "signup" && <small>Choisissez au moins 12 caractères. Cette exigence s'applique aux nouveaux comptes ; elle ne modifie pas les mots de passe des comptes existants.</small>}</label>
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
