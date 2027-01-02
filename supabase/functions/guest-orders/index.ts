import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

function createCancellationToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return toHex(bytes);
}

function normalizePhone(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, "");
  // Burkina Faso national numbers contain exactly 8 digits.
  if (/^[0-9]{8}$/.test(compact)) return `+226${compact}`;
  if (/^00226[0-9]{8}$/.test(compact)) return `+${compact.slice(2)}`;
  if (/^226[0-9]{8}$/.test(compact)) return `+${compact}`;
  return compact;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Méthode non autorisée." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) return respond({ error: "Service temporairement indisponible." }, 500);

  let body: { action?: unknown; listingId?: unknown; expectedPrice?: unknown; name?: unknown; phone?: unknown; token?: unknown; orderId?: unknown; website?: unknown };
  try {
    body = await request.json();
  } catch {
    return respond({ error: "Requête invalide." }, 400);
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (body.action === "cancel") {
    const orderId = typeof body.orderId === "string" ? body.orderId : "";
    const token = typeof body.token === "string" ? body.token : "";
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(orderId) || !/^[a-f0-9]{64}$/.test(token)) {
      return respond({ error: "Lien d'annulation invalide." }, 400);
    }

    const tokenHash = await sha256(token);
    const { data, error } = await admin
      .from("orders")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", orderId)
      .is("buyer_id", null)
      .eq("guest_cancel_token_hash", tokenHash)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (error) return respond({ error: "Impossible d'annuler cette commande pour le moment." }, 500);
    if (!data) return respond({ error: "Ce lien est invalide ou la commande n'est plus en attente." }, 409);
    return respond({ success: true });
  }

  if (body.action !== "create") return respond({ error: "Action inconnue." }, 400);
  if (typeof body.website === "string" && body.website.trim()) {
    return respond({ error: "Demande refusée." }, 400);
  }

  const listingId = typeof body.listingId === "string" ? body.listingId : "";
  const expectedPrice = typeof body.expectedPrice === "number" ? body.expectedPrice : Number.NaN;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = typeof body.phone === "string" ? normalizePhone(body.phone) : "";
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(listingId)) return respond({ error: "Annonce invalide." }, 400);
  if (!Number.isSafeInteger(expectedPrice) || expectedPrice <= 0) return respond({ error: "Prix de commande invalide." }, 400);
  if (name.length < 2 || name.length > 120) return respond({ error: "Saisissez un nom de 2 à 120 caractères." }, 400);
  if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) {
    return respond({ error: "Saisissez votre WhatsApp au format international, par exemple +22670000000." }, 400);
  }

  const ip = request.headers.get("cf-connecting-ip")
    ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? request.headers.get("x-real-ip");
  if (!ip) return respond({ error: "Impossible de sécuriser cette demande. Réessayez plus tard." }, 503);

  const ipHash = await sha256(serviceRoleKey + ":" + ip);
  const { data: allowed, error: rateError } = await admin.rpc("consume_guest_order_rate_limit", { p_ip_hash: ipHash });
  if (rateError) return respond({ error: "Service temporairement indisponible." }, 503);
  if (!allowed) return respond({ error: "Trop de demandes depuis cette connexion. Réessayez dans 15 minutes." }, 429);

  const { data: listing, error: listingError } = await admin
    .from("listings")
    .select("id,owner_id,price_xof,status")
    .eq("id", listingId)
    .eq("status", "published")
    .maybeSingle();

  if (listingError) return respond({ error: "Impossible de vérifier cette annonce." }, 500);
  if (!listing || Number(listing.price_xof) <= 0) {
    return respond({ error: "Cette annonce n'est plus disponible." }, 404);
  }
  if (Number(listing.price_xof) !== expectedPrice) {
    return respond({ error: "Le prix de cette annonce a changé. Actualisez la page avant de commander." }, 409);
  }

  const cancellationToken = createCancellationToken();
  const tokenHash = await sha256(cancellationToken);
  const { data: order, error: insertError } = await admin
    .from("orders")
    .insert({
      listing_id: listing.id,
      buyer_id: null,
      buyer_name: name,
      buyer_phone: phone,
      guest_cancel_token_hash: tokenHash,
      seller_id: listing.owner_id,
      amount_xof: listing.price_xof,
      currency: "XOF",
      status: "pending",
    })
    .select("id")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      return respond({ error: "Une commande de ce numéro est déjà en attente pour cette annonce." }, 409);
    }
    return respond({ error: "Impossible d'enregistrer la commande. Vérifiez les informations et réessayez." }, 500);
  }

  return respond({ success: true, orderId: order.id, cancellationToken });
});
