import { Image, ImageType } from "jsr:@matmen/imagescript@4.6.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 25_000_000;

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Méthode non autorisée." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return respond({ error: "Authentification requise." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !publishableKey || !serviceRoleKey) return respond({ error: "Service temporairement indisponible." }, 500);

  const userClient = createClient(url, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await userClient.auth.getUser();
  if (authError || !auth.user) return respond({ error: "Session invalide. Reconnectez-vous." }, 401);

  let body: { listingId?: unknown; quarantinePath?: unknown; position?: unknown };
  try { body = await request.json(); } catch { return respond({ error: "Requête invalide." }, 400); }

  const listingId = typeof body.listingId === "string" ? body.listingId : "";
  const quarantinePath = typeof body.quarantinePath === "string" ? body.quarantinePath : "";
  const position = body.position;
  const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
  if (!new RegExp("^" + uuid + "$", "i").test(listingId)
    || !new RegExp("^" + auth.user.id + "/" + listingId + "/" + uuid + "\\.(jpg|png|webp)$", "i").test(quarantinePath)
    || !Number.isInteger(position) || (position as number) < 0 || (position as number) > 5) {
    return respond({ error: "Référence de photo invalide." }, 400);
  }

  const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let finalPath: string | null = null;
  try {
    const { data: listing, error: listingError } = await admin.from("listings")
      .select("id,owner_id").eq("id", listingId).maybeSingle();
    if (listingError || !listing || listing.owner_id !== auth.user.id) return respond({ error: "Cette annonce ne vous appartient pas." }, 403);

    const { count, error: countError } = await admin.from("listing_images")
      .select("id", { count: "exact", head: true }).eq("listing_id", listingId);
    if (countError) throw countError;
    if ((count ?? 0) >= 6) return respond({ error: "Une annonce peut contenir six photos maximum." }, 409);

    const { data: file, error: downloadError } = await admin.storage.from("listing-image-quarantine").download(quarantinePath);
    if (downloadError || !file) return respond({ error: "Photo temporaire introuvable. Réessayez l'envoi." }, 400);
    if (file.size <= 0 || file.size > MAX_BYTES) return respond({ error: "Chaque photo doit peser 5 Mo maximum." }, 413);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const detected = ImageType.getType(bytes);
    const extension = quarantinePath.toLowerCase().split(".").pop();
    const expected = extension === "jpg" ? "jpeg" : extension === "png" ? "png" : "webp";
    if (detected !== expected) return respond({ error: "Le contenu du fichier ne correspond pas à son format annoncé." }, 415);

    const info = ImageType.info(bytes);
    if (!info || info.width < 1 || info.height < 1 || info.width * info.height > MAX_PIXELS) {
      return respond({ error: "Cette photo ne peut pas être traitée. Essayez une autre image de 5 Mo maximum." }, 422);
    }
    if (info.frameCount !== 1) {
      return respond({ error: "Les images animées ne sont pas acceptées. Envoyez une photo fixe." }, 415);
    }
    const decoded = await Image.decode(bytes, { maxPixels: MAX_PIXELS });
    if (decoded.width !== info.width || decoded.height !== info.height) {
      return respond({ error: "La photo est endommagée ou invalide." }, 422);
    }

    // Re-encode decoded pixels to remove untrusted metadata and trailing/polyglot payloads.
    const normalizedBytes = extension === "jpg"
      ? await decoded.encodeJPEG({ quality: 90 })
      : extension === "png"
        ? await decoded.encodePNG()
        : await decoded.encodeWebP({ quality: 90 });
    if (normalizedBytes.byteLength === 0 || normalizedBytes.byteLength > MAX_BYTES) {
      return respond({ error: "La photo traitée dépasse la limite de 5 Mo." }, 413);
    }

    const contentType = extension === "jpg" ? "image/jpeg" : extension === "png" ? "image/png" : "image/webp";
    const { error: uploadError } = await admin.storage.from("listing-images").upload(quarantinePath, normalizedBytes, {
      contentType,
      cacheControl: "3600",
      upsert: false,
    });
    if (uploadError) throw uploadError;
    finalPath = quarantinePath;

    const { error: rowError } = await admin.from("listing_images").insert({
      listing_id: listingId, owner_id: auth.user.id, storage_path: finalPath, position,
    });
    if (rowError) throw rowError;

    await admin.storage.from("listing-image-quarantine").remove([quarantinePath]);
    return respond({ success: true });
  } catch (error) {
    if (finalPath) await admin.storage.from("listing-images").remove([finalPath]);
    if (error instanceof Error && error.message.includes("LISTING_IMAGE_LIMIT_EXCEEDED")) {
      return respond({ error: "Une annonce peut contenir six photos maximum." }, 409);
    }
    console.error("Échec de validation photo:", error instanceof Error ? error.message : "erreur inconnue");
    return respond({ error: "Impossible de valider ou d'enregistrer cette photo. Réessayez." }, 500);
  } finally {
    await admin.storage.from("listing-image-quarantine").remove([quarantinePath]);
  }
});
