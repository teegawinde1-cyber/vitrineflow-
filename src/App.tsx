import { useEffect, useState } from "react";
import { ArrowRight, Search, ShieldCheck, Store, Smartphone, ShoppingBag } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

type Listing = {
  id: string;
  title: string;
  description: string;
  price_xof: number;
  created_at: string;
};

export default function App() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) { setLoading(false); return; }
      const { data, error: queryError } = await supabase
        .from("listings")
        .select("id,title,description,price_xof,created_at")
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(24);
      if (!active) return;
      if (queryError) setError("Impossible de charger les annonces pour le moment.");
      else setListings((data ?? []) as Listing[]);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, []);

  return <main>
    <header className="topbar">
      <a className="brand" href="/" aria-label="VitrineFlow accueil"><span className="brand-mark">V</span> VitrineFlow</a>
      <nav><a href="#annonces">Explorer</a><a href="#securite">Sécurité</a></nav>
      <a className="nav-cta" href="#annonces">Découvrir <ArrowRight size={16}/></a>
    </header>
    <section className="hero">
      <div className="hero-copy">
        <span className="eyebrow"><span className="live-dot"/> LE MARCHÉ LOCAL, EN TOUTE CONFIANCE</span>
        <h1>Les bonnes affaires<br/><em>commencent ici.</em></h1>
        <p>Achetez et vendez des produits et services près de chez vous, simplement et en francs CFA.</p>
        <a className="primary" href="#annonces">Explorer les annonces <ArrowRight size={18}/></a>
        <div className="trustline"><ShieldCheck size={17}/> Des comptes et des transactions protégés</div>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="orb orb-one"/><div className="orb orb-two"/>
        <div className="floating-card"><ShoppingBag size={22}/><b>Le commerce local</b><small>Plus proche. Plus simple.</small></div>
        <div className="floating-phone"><Smartphone size={34}/><span>VitrineFlow</span><b>+226</b></div>
      </div>
    </section>
    <section className="stats">
      <div><b>100%</b><span>pensé pour le marché local</span></div>
      <div><b>FCFA</b><span>des prix clairs, sans conversion</span></div>
      <div><b>24/7</b><span>votre vitrine accessible en ligne</span></div>
    </section>
    <section className="listings-section" id="annonces">
      <div className="section-heading"><div><span className="eyebrow">À DÉCOUVRIR</span><h2>Les annonces récentes</h2></div><span className="section-note"><Search size={16}/> Explorez les offres locales</span></div>
      {!isSupabaseConfigured && <div className="notice">La connexion à Supabase n'est pas encore configurée. Ajoutez les variables d'environnement pour afficher les annonces.</div>}
      {error && <div className="notice">{error}</div>}
      {loading ? <div className="empty">Chargement des annonces…</div> : listings.length ? <div className="listing-grid">
        {listings.map(item => <article className="listing" key={item.id}><div className="listing-icon"><Store size={26}/></div><div><h3>{item.title}</h3><p>{item.description}</p><b>{new Intl.NumberFormat("fr-FR").format(item.price_xof)} FCFA</b></div></article>)}
      </div> : <div className="empty"><ShoppingBag size={30}/><b>Aucune annonce publiée pour le moment</b><span>Les nouvelles offres apparaîtront ici.</span></div>}
    </section>
    <section className="security" id="securite"><ShieldCheck size={30}/><div><h2>La confiance avant tout.</h2><p>Les paiements ne seront confirmés qu'après validation côté serveur par le fournisseur officiel. Une capture d'écran ou un SMS transféré ne suffira jamais.</p></div></section>
    <footer>© {new Date().getFullYear()} VitrineFlow · Burkina Faso <span>Une marketplace pensée pour tous.</span></footer>
  </main>;
}