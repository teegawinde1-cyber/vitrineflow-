import { useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { ArrowLeft, Archive, Camera, CheckCircle2, ImagePlus, LoaderCircle, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import SellerOrdersPanel from "./SellerOrdersPanel";

type ListingStatus = "draft" | "published" | "archived";
type ListingImage = { id: string; storage_path: string; url: string };
type ListingVideo = { id: string; storage_path: string; url: string; duration_seconds: number };
type SellerListing = {
  id: string; title: string; description: string; price_xof: number;
  status: ListingStatus; created_at: string; images: ListingImage[]; video: ListingVideo | null;
};

const formatPrice = (value: number) => new Intl.NumberFormat("fr-FR").format(value);
const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
const maxFileSize = 5 * 1024 * 1024;
const maxVideoSize = 25 * 1024 * 1024;

export default function SellerDashboard({ user, onBack, onProfileUpdate }: { user: User; onBack: () => void; onProfileUpdate: (profile: { business_name: string | null; navigation_display: "personal" | "business" | "both" }) => void }) {
  const [listings, setListings] = useState<SellerListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [existingPhotoCount, setExistingPhotoCount] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [navigationDisplay, setNavigationDisplay] = useState<"personal" | "business" | "both">("personal");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.from("profiles").select("business_name,navigation_display").eq("id", user.id).maybeSingle()
      .then(({ data, error: profileLoadError }) => {
        if (!active) return;
        if (profileLoadError) setProfileError("Impossible de charger les informations de votre boutique.");
        else {
          setBusinessName(data?.business_name ?? "");
          setNavigationDisplay(data?.navigation_display === "business" || data?.navigation_display === "both" ? data.navigation_display : "personal");
        }
      });
    return () => { active = false; };
  }, [user.id]);

  async function saveProfileSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setProfileBusy(true); setProfileError(""); setProfileMessage("");
    const normalizedBusinessName = businessName.trim();
    try {
      const { data, error: updateError } = await supabase.from("profiles")
        .update({ business_name: normalizedBusinessName || null, navigation_display: navigationDisplay, updated_at: new Date().toISOString() })
        .eq("id", user.id)
        .select("business_name,navigation_display")
        .single();
      if (updateError) throw updateError;
      onProfileUpdate({ business_name: data.business_name, navigation_display: data.navigation_display });
      setProfileMessage("Les informations de votre navigation ont été enregistrées.");
    } catch {
      setProfileError("Impossible d'enregistrer ces informations. Vérifiez votre connexion et réessayez.");
    } finally { setProfileBusy(false); }
  }

  async function loadListings() {
    if (!supabase) return;
    setLoading(true);
    const { data, error: queryError } = await supabase
      .from("listings")
      .select("id,title,description,price_xof,status,created_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });
    if (queryError) {
      setError("Impossible de charger vos annonces.");
      setLoading(false);
      return;
    }
    const rows = data ?? [];
    const ids = rows.map(row => row.id);
    let imagesByListing = new Map<string, ListingImage[]>();
    if (ids.length) {
      const { data: imageRows } = await supabase
        .from("listing_images")
        .select("id,listing_id,storage_path")
        .in("listing_id", ids)
        .order("position", { ascending: true });
      const signed = await Promise.all((imageRows ?? []).map(async image => {
        const { data: signedData } = await supabase!.storage.from("listing-images").createSignedUrl(image.storage_path, 3600);
        return { ...image, url: signedData?.signedUrl ?? "" };
      }));
      imagesByListing = new Map<string, ListingImage[]>();
      for (const image of signed) {
        const current = imagesByListing.get(image.listing_id) ?? [];
        current.push({ id: image.id, storage_path: image.storage_path, url: image.url });
        imagesByListing.set(image.listing_id, current);
      }
    }
    const { data: videoRows } = ids.length ? await supabase
      .from("listing_videos")
      .select("id,listing_id,storage_path,duration_seconds")
      .in("listing_id", ids) : { data: [] };
    const signedVideos = await Promise.all((videoRows ?? []).map(async video => {
      const { data: signedData } = await supabase!.storage.from("listing-videos").createSignedUrl(video.storage_path, 3600);
      return { ...video, url: signedData?.signedUrl ?? "" };
    }));
    const videosByListing = new Map(signedVideos.map(video => [video.listing_id, {
      id: video.id, storage_path: video.storage_path, url: video.url, duration_seconds: Number(video.duration_seconds)
    }]));
    setListings(rows.map(row => ({
      id: row.id, title: row.title, description: row.description,
      price_xof: Number(row.price_xof), status: row.status as ListingStatus,
      created_at: row.created_at, images: imagesByListing.get(row.id) ?? [], video: videosByListing.get(row.id) ?? null
    })));
    setLoading(false);
  }

  useEffect(() => { void loadListings(); }, [user.id]);

  function resetForm() {
    setEditing(null); setTitle(""); setDescription(""); setPrice("");
    setPhotos([]); setVideoFile(null); setVideoDuration(null); setExistingPhotoCount(0); setShowForm(false);
  }

  function beginEdit(item: SellerListing) {
    setEditing(item.id); setTitle(item.title); setDescription(item.description);
    setPrice(String(item.price_xof)); setPhotos([]); setVideoFile(null); setVideoDuration(null); setExistingPhotoCount(item.images.length); setShowForm(true);
    setError(""); setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function selectPhotos(files: FileList | null) {
    if (!files) return;
    const selected = Array.from(files);
    const remaining = Math.max(0, 6 - existingPhotoCount - photos.length);
    if (selected.length > remaining) {
      setError(`Cette annonce peut contenir 6 photos au maximum. Il reste ${remaining} emplacement(s).`);
      return;
    }
    const invalid = selected.find(file => !allowedTypes.includes(file.type) || file.size > maxFileSize);
    if (invalid) {
      setError("Formats acceptés : JPG, PNG ou WebP. Taille maximale : 5 Mo par photo.");
      return;
    }
    setError("");
    setPhotos(current => [...current, ...selected]);
  }

  async function selectVideo(file: File | null) {
    setVideoFile(null); setVideoDuration(null);
    if (!file) return;
    if (!["video/mp4", "video/webm"].includes(file.type) || file.size > maxVideoSize) {
      setError("Formats acceptés : MP4 ou WebM. Taille maximale : 25 Mo.");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const duration = await new Promise<number>((resolve, reject) => {
        const element = document.createElement("video");
        element.preload = "metadata";
        element.onloadedmetadata = () => resolve(element.duration);
        element.onerror = () => reject(new Error("Impossible de lire cette vidéo."));
        element.src = url;
      });
      if (!Number.isFinite(duration) || duration <= 0 || duration > 30) {
        setError("La vidéo doit durer 30 secondes maximum.");
        return;
      }
      setError(""); setVideoFile(file); setVideoDuration(duration);
    } catch {
      setError("Impossible de vérifier la durée de cette vidéo. Essayez un fichier MP4 ou WebM.");
    } finally { URL.revokeObjectURL(url); }
  }

  async function uploadVideo(listingId: string) {
    if (!supabase || !videoFile || videoDuration === null) return;
    const extension = videoFile.type === "video/mp4" ? "mp4" : "webm";
    const path = `${user.id}/${listingId}/${crypto.randomUUID()}.${extension}`;
    const quarantine = supabase.storage.from("listing-video-quarantine");
    const { error: uploadError } = await quarantine.upload(path, videoFile, {
      contentType: videoFile.type, cacheControl: "60", upsert: false
    });
    if (uploadError) throw uploadError;

    try {
      const { data, error: validationError } = await supabase.functions.invoke("validate-listing-video", {
        body: { listingId, quarantinePath: path }
      });
      if (validationError) {
        const response = validationError.context;
        if (response instanceof Response) {
          const payload = await response.clone().json().catch(() => null) as { error?: string } | null;
          throw new Error(payload?.error || "La validation serveur de la vidéo a échoué.");
        }
        throw validationError;
      }
      if (!data?.success || typeof data.durationSeconds !== "number") {
        throw new Error("La validation de la vidéo a échoué. Essayez un autre fichier MP4 ou WebM.");
      }
    } catch (cause) {
      await quarantine.remove([path]);
      throw cause;
    }
  }

  async function uploadPhotos(listingId: string) {
    if (!supabase || photos.length === 0) return;
    const uploadedPaths: string[] = [];
    const quarantinePaths: string[] = [];
    try {
      for (let index = 0; index < photos.length; index += 1) {
        const file = photos[index];
        const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
        const path = `${user.id}/${listingId}/${crypto.randomUUID()}.${extension}`;
        const { error: quarantineError } = await supabase.storage.from("listing-image-quarantine").upload(path, file, {
          contentType: file.type, cacheControl: "3600", upsert: false
        });
        if (quarantineError) throw quarantineError;
        quarantinePaths.push(path);

        const { data, error: validationError } = await supabase.functions.invoke("validate-listing-image", {
          body: { listingId, quarantinePath: path, position: existingPhotoCount + index }
        });
        const result = data as { success?: boolean; error?: string } | null;
        if (validationError || !result?.success) {
          throw new Error(result?.error || "Impossible de vérifier cette photo. Réessayez avec une autre image.");
        }
        uploadedPaths.push(path);
        quarantinePaths.splice(quarantinePaths.indexOf(path), 1);
      }
    } catch (cause) {
      if (uploadedPaths.length) {
        await supabase.from("listing_images").delete().in("storage_path", uploadedPaths);
        await supabase.storage.from("listing-images").remove(uploadedPaths);
      }
      if (quarantinePaths.length) await supabase.storage.from("listing-image-quarantine").remove(quarantinePaths);
      throw cause;
    }
  }

  async function saveListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const publish = event.currentTarget.dataset.publish === "true";
    if (title.trim().length < 2) { setError("Le titre doit contenir au moins 2 caractères."); return; }
    const amount = Number(price);
    if (!Number.isSafeInteger(amount) || amount < 0) {
      setError("Saisissez un prix entier valide en FCFA.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    let listingId = editing;
    try {
      if (editing) {
        const { error: updateError } = await supabase.from("listings")
          .update({ title: title.trim(), description: description.trim(), price_xof: amount, updated_at: new Date().toISOString() })
          .eq("id", editing).eq("owner_id", user.id);
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase.from("listings").insert({
          owner_id: user.id, title: title.trim(), description: description.trim(),
          price_xof: amount, currency: "XOF", status: "draft"
        }).select("id").single();
        if (insertError) throw insertError;
        listingId = data.id;
      }
      if (!listingId) throw new Error("Identifiant de l'annonce introuvable.");
      await uploadPhotos(listingId);
      await uploadVideo(listingId);
      setPhotos([]); setVideoFile(null); setVideoDuration(null);
      if (publish) {
        const { error: publishError } = await supabase.from("listings")
          .update({ status: "published", updated_at: new Date().toISOString() })
          .eq("id", listingId).eq("owner_id", user.id);
        if (publishError) throw publishError;
      }
      setMessage(publish ? "Votre annonce est publiée." : "Votre annonce a été enregistrée.");
      resetForm();
      await loadListings();
    } catch (cause) {
      if (listingId) setEditing(listingId);
      setError(cause instanceof Error ? cause.message : "Enregistrement impossible. Réessayez.");
      await loadListings();
    } finally { setBusy(false); }
  }

  async function changeStatus(item: SellerListing, status: ListingStatus) {
    if (!supabase) return;
    setBusy(true); setError(""); setMessage("");
    const { error: updateError } = await supabase.from("listings")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", item.id).eq("owner_id", user.id);
    if (updateError) setError("Impossible de modifier le statut de cette annonce.");
    else setMessage(status === "published" ? "Annonce publiée." : status === "archived" ? "Annonce archivée." : "Annonce remise en brouillon.");
    await loadListings();
    setBusy(false);
  }

  async function deleteListing(item: SellerListing) {
    if (!supabase) return;
    const confirmed = window.confirm(
      "Supprimer définitivement « " + item.title + " » ?\n\nCette action est irréversible. Une annonce ayant déjà reçu une commande ne peut pas être supprimée : elle doit être archivée pour conserver l'historique."
    );
    if (!confirmed) return;

    setBusy(true); setError(""); setMessage("");
    try {
      const { data: orders, error: ordersError } = await supabase
        .from("orders").select("id").eq("listing_id", item.id).limit(1);
      if (ordersError) throw ordersError;
      if (orders?.length) {
        setError("Cette annonce est liée à une commande. Archivez-la pour conserver l'historique des transactions.");
        return;
      }

      const [imagesResult, videosResult] = await Promise.all([
        supabase.from("listing_images").select("storage_path").eq("listing_id", item.id),
        supabase.from("listing_videos").select("storage_path").eq("listing_id", item.id)
      ]);
      if (imagesResult.error) throw imagesResult.error;
      if (videosResult.error) throw videosResult.error;

      const imagePaths = (imagesResult.data ?? []).map(row => row.storage_path);
      const videoPaths = (videosResult.data ?? []).map(row => row.storage_path);
      if (imagePaths.length) {
        const { error: storageError } = await supabase.storage.from("listing-images").remove(imagePaths);
        if (storageError) throw storageError;
      }
      if (videoPaths.length) {
        const { error: storageError } = await supabase.storage.from("listing-videos").remove(videoPaths);
        if (storageError) throw storageError;
      }

      const { data: deleted, error: deleteError } = await supabase
        .from("listings").delete().eq("id", item.id).eq("owner_id", user.id).select("id").maybeSingle();
      if (deleteError) throw deleteError;
      if (!deleted) throw new Error("La suppression n'a pas été autorisée. Actualisez la page et réessayez.");

      setMessage("Annonce supprimée définitivement.");
      await loadListings();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Suppression impossible. Réessayez.");
      await loadListings();
    } finally {
      setBusy(false);
    }
  }

  function submitListing(publish: boolean) {
    const form = document.getElementById("seller-listing-form") as HTMLFormElement | null;
    if (!form) return;
    form.dataset.publish = String(publish);
    form.requestSubmit();
  }

  const publishedCount = listings.filter(item => item.status === "published").length;
  const draftCount = listings.filter(item => item.status === "draft").length;

  return <main className="seller-page">
    <header className="seller-topbar">
      <button className="seller-back" type="button" onClick={onBack}><ArrowLeft size={17}/> Retour à la vitrine</button>
      <span className="seller-brand">VitrineFlow <small>ESPACE VENDEUR</small></span>
      <span className="seller-email">{user.email}</span>
    </header>
    <section className="seller-content">
      <div className="seller-heading">
        <div><span className="eyebrow">VOTRE ACTIVITÉ</span><h1>Mes annonces</h1><p>Créez et gérez votre vitrine en quelques instants.</p></div>
        <button className="primary" type="button" onClick={() => { resetForm(); setShowForm(true); setError(""); setMessage(""); }}><Plus size={18}/> Nouvelle annonce</button>
      </div>
      <section className="seller-profile-card">
        <div><h2>Nom de votre boutique</h2><p>Choisissez le nom qui apparaîtra dans la navigation de votre compte.</p></div>
        <form onSubmit={event => void saveProfileSettings(event)}>
          <label>Nom de la boutique ou de l'entreprise<input type="text" maxLength={120} value={businessName} onChange={event => setBusinessName(event.target.value)} placeholder="Ex. Boutique Wendkouni"/></label>
          <label>Afficher dans la navigation
            <select value={navigationDisplay} onChange={event => setNavigationDisplay(event.target.value as "personal" | "business" | "both")}>
              <option value="personal">Mon nom personnel uniquement</option>
              <option value="business">Le nom de ma boutique uniquement</option>
              <option value="both">Les deux noms</option>
            </select>
          </label>
          {profileError && <p className="seller-error" role="alert">{profileError}</p>}
          {profileMessage && <p className="seller-message" role="status">{profileMessage}</p>}
          <button className="seller-save" type="submit" disabled={profileBusy}>{profileBusy ? "Enregistrement…" : "Enregistrer les préférences"}</button>
        </form>
      </section>
      <SellerOrdersPanel sellerId={user.id} />
      <div className="seller-stats">
        <div><span>Annonces au total</span><b>{listings.length}</b></div>
        <div><span>Publiées</span><b>{publishedCount}</b></div>
        <div><span>Brouillons</span><b>{draftCount}</b></div>
      </div>
      {message && <div className="seller-message" role="status"><CheckCircle2 size={17}/>{message}</div>}
      {error && <div className="seller-error" role="alert">{error}</div>}
      {showForm && <section className="seller-form-card">
        <div className="seller-form-heading"><div><h2>{editing ? "Modifier l'annonce" : "Créer une annonce"}</h2><p>Les photos JPG, PNG ou WebP sont limitées à 5 Mo chacune (6 maximum).</p></div><button type="button" className="seller-cancel" onClick={resetForm}>Annuler</button></div>
        <form id="seller-listing-form" data-publish="false" onSubmit={event => void saveListing(event)}>
          <label>Titre de l'annonce<input required minLength={2} maxLength={160} value={title} onChange={event => setTitle(event.target.value)} placeholder="Ex. Téléphone Samsung Galaxy"/></label>
          <label>Description<textarea maxLength={10000} rows={4} value={description} onChange={event => setDescription(event.target.value)} placeholder="Décrivez le produit ou service…"/></label>
          <label>Prix en FCFA<input required type="number" min="0" step="1" inputMode="numeric" value={price} onChange={event => setPrice(event.target.value)} placeholder="Ex. 75000"/></label>
          <div className="photo-picker"><label htmlFor="listing-photos"><ImagePlus size={19}/> Ajouter des photos</label><input id="listing-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event => selectPhotos(event.target.files)} disabled={existingPhotoCount + photos.length >= 6}/><span>{existingPhotoCount + photos.length}/6 photo(s) au total{existingPhotoCount > 0 ? ` · ${existingPhotoCount} déjà enregistrée(s)` : ""}</span></div>
          <div className="photo-picker video-picker"><label htmlFor="listing-video"><Camera size={19}/> Ajouter une vidéo</label><input id="listing-video" type="file" accept="video/mp4,video/webm" onChange={event => void selectVideo(event.target.files?.[0] ?? null)} disabled={Boolean(listings.find(item => item.id === editing)?.video)}/><span>{listings.find(item => item.id === editing)?.video ? "Une vidéo est déjà enregistrée pour cette annonce." : videoFile && videoDuration !== null ? `${videoFile.name} · ${videoDuration.toFixed(1)} s` : "MP4 ou WebM · 30 secondes maximum · 25 Mo maximum"}</span></div>
          {photos.length > 0 && <ul className="selected-photos">{photos.map((file, index) => <li key={`${file.name}-${index}`}><Camera size={14}/>{file.name}</li>)}</ul>}
          <div className="seller-form-actions"><button className="seller-save" type="button" onClick={() => submitListing(false)} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : null} Enregistrer en brouillon</button><button className="primary" type="button" disabled={busy} onClick={() => submitListing(true)}><Send size={16}/> Publier maintenant</button></div>
        </form>
      </section>}
      <div className="seller-list-heading"><h2>Votre catalogue</h2><span>{listings.length} annonce(s)</span></div>
      {loading ? <div className="seller-empty"><LoaderCircle className="spin" size={22}/> Chargement de vos annonces…</div> : listings.length === 0 ? <div className="seller-empty"><ImagePlus size={30}/><b>Votre vitrine est encore vide</b><span>Créez votre première annonce pour commencer à vendre.</span></div> : <div className="seller-list">
        {listings.map(item => <article className="seller-item" key={item.id}>
          <div className="seller-thumb">{item.images[0]?.url ? <img src={item.images[0].url} alt={item.title}/> : <Camera size={25}/>}</div>
          <div className="seller-item-main"><div className="seller-item-title"><h3>{item.title}</h3><span className={`status-pill ${item.status}`}>{item.status === "published" ? "Publiée" : item.status === "draft" ? "Brouillon" : "Archivée"}</span></div><p>{item.description || "Aucune description."}</p><b>{formatPrice(item.price_xof)} FCFA</b><small>{item.images.length} photo(s){item.video ? ` · vidéo ${item.video.duration_seconds.toFixed(1)} s` : ""}</small></div>
          <div className="seller-item-actions"><button type="button" onClick={() => beginEdit(item)} disabled={busy}><Pencil size={15}/> Modifier</button>{item.status === "draft" && <button type="button" onClick={() => void changeStatus(item, "published")} disabled={busy}><Send size={15}/> Publier</button>}{item.status === "published" && <button type="button" onClick={() => void changeStatus(item, "archived")} disabled={busy}><Archive size={15}/> Archiver</button>}{item.status === "archived" && <button type="button" onClick={() => void changeStatus(item, "published")} disabled={busy}><CheckCircle2 size={15}/> Republier</button>}<button className="danger-action" type="button" onClick={() => void deleteListing(item)} disabled={busy}><Trash2 size={15}/> Supprimer</button></div>
        </article>)}
      </div>}
    </section>
  </main>;
}
