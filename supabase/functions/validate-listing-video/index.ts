import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { Buffer } from "node:buffer";
import { extractMediaDuration } from "npm:@supadata/media-probe@0.2.0";

// music-metadata (used by media-probe) expects the Node Buffer global.
(globalThis as typeof globalThis & { Buffer: typeof Buffer }).Buffer = Buffer;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const MAX_DURATION_SECONDS = 30;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function hasExpectedSignature(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === "video/mp4") {
    // ISO Base Media File Format: the first box must identify the file type.
    return bytes.length >= 12
      && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp";
  }
  if (mimeType === "video/webm") {
    return bytes.length >= 4
      && bytes[0] === 0x1a
      && bytes[1] === 0x45
      && bytes[2] === 0xdf
      && bytes[3] === 0xa3;
  }
  return false;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Méthode non autorisée." }, 405);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return jsonResponse({ error: "Authentification requise." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    console.error("Configuration serveur incomplète.");
    return jsonResponse({ error: "Service temporairement indisponible." }, 500);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) {
    return jsonResponse({ error: "Session invalide. Reconnectez-vous." }, 401);
  }
  const user = authData.user;

  let payload: { listingId?: unknown; quarantinePath?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Requête invalide." }, 400);
  }

  const listingId = typeof payload.listingId === "string" ? payload.listingId : "";
  const quarantinePath = typeof payload.quarantinePath === "string" ? payload.quarantinePath : "";
  const uuidPattern = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
  if (
    !new RegExp("^" + uuidPattern + "$", "i").test(listingId)
    || !new RegExp("^" + user.id + "/" + listingId + "/" + uuidPattern + "\\.(mp4|webm)$", "i").test(quarantinePath)
  ) {
    return jsonResponse({ error: "Référence de vidéo invalide." }, 400);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let finalPath: string | null = null;
  try {
    const { data: listing, error: listingError } = await admin
      .from("listings")
      .select("id, owner_id")
      .eq("id", listingId)
      .maybeSingle();

    if (listingError || !listing || listing.owner_id !== user.id) {
      return jsonResponse({ error: "Cette annonce ne vous appartient pas." }, 403);
    }

    const { data: existingVideo, error: existingError } = await admin
      .from("listing_videos")
      .select("id")
      .eq("listing_id", listingId)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existingVideo) {
      return jsonResponse({ error: "Cette annonce possède déjà une vidéo." }, 409);
    }

    const { data: file, error: downloadError } = await admin.storage
      .from("listing-video-quarantine")
      .download(quarantinePath);
    if (downloadError || !file) {
      return jsonResponse({ error: "Vidéo temporaire introuvable. Réessayez l'envoi." }, 400);
    }

    if (file.size <= 0 || file.size > MAX_VIDEO_BYTES) {
      return jsonResponse({ error: "La vidéo doit peser 25 Mo maximum." }, 400);
    }

    const extension = quarantinePath.toLowerCase().endsWith(".mp4") ? "mp4" : "webm";
    const expectedMime = extension === "mp4" ? "video/mp4" : "video/webm";
    const signature = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (!hasExpectedSignature(signature, expectedMime)) {
      return jsonResponse({ error: "Le contenu du fichier ne correspond pas à une vidéo MP4 ou WebM valide." }, 415);
    }

    const { data: signed, error: signedError } = await admin.storage
      .from("listing-video-quarantine")
      .createSignedUrl(quarantinePath, 90);
    if (signedError || !signed?.signedUrl) throw signedError ?? new Error("Impossible de lire le fichier temporaire.");

    const media = await extractMediaDuration(signed.signedUrl, {
      contentType: expectedMime,
      fileSize: file.size,
      timeout: 12000,
      fetch: fetch,
    });
    const duration = media.duration;
    if (typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0) {
      return jsonResponse({ error: "Durée vidéo illisible côté serveur. Réexportez la vidéo en MP4 ou WebM standard." }, 422);
    }
    if (duration > MAX_DURATION_SECONDS) {
      return jsonResponse({ error: "La vidéo dépasse la limite de 30 secondes." }, 422);
    }

    const destinationPath = quarantinePath;
    const { error: finalUploadError } = await admin.storage
      .from("listing-videos")
      .upload(destinationPath, file, {
        contentType: expectedMime,
        cacheControl: "3600",
        upsert: false,
      });
    if (finalUploadError) throw finalUploadError;
    // Mark the object as ours only after this invocation successfully created it.
    // Otherwise cleanup could delete a pre-existing final object after an upload conflict.
    finalPath = destinationPath;

    const { error: rowError } = await admin.from("listing_videos").insert({
      listing_id: listingId,
      owner_id: user.id,
      storage_path: finalPath,
      duration_seconds: Number(duration.toFixed(2)),
    });
    if (rowError) throw rowError;

    await admin.storage.from("listing-video-quarantine").remove([quarantinePath]);
    return jsonResponse({ success: true, durationSeconds: Number(duration.toFixed(2)) });
  } catch (error) {
    if (finalPath) {
      await admin.storage.from("listing-videos").remove([finalPath]);
    }
    console.error("Échec de validation de vidéo:", error instanceof Error ? error.message : "erreur inconnue");
    return jsonResponse({ error: "Impossible de valider ou d'enregistrer cette vidéo. Réessayez." }, 500);
  } finally {
    await admin.storage.from("listing-video-quarantine").remove([quarantinePath]);
  }
});
