import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";

const BUCKET = "listing-video-quarantine";
const RETENTION_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 1000;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const UUID_ONLY = new RegExp("^" + UUID + "$", "i");
const QUARANTINE_PATH = new RegExp("^" + UUID + "/" + UUID + "/" + UUID + "\\.(mp4|webm)$", "i");

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Méthode non autorisée." }, 405);
  }

  const expectedSecret = Deno.env.get("CLEANUP_SECRET");
  const suppliedSecret = request.headers.get("x-cleanup-secret");
  if (!expectedSecret || !suppliedSecret || suppliedSecret !== expectedSecret) {
    return jsonResponse({ error: "Non autorisé." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Configuration de nettoyage incomplète.");
    return jsonResponse({ error: "Service temporairement indisponible." }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const cutoff = Date.now() - RETENTION_MS;
  const candidates: string[] = [];
  let scanned = 0;

  async function scanFolder(folder: string, depth = 0): Promise<void> {
    let offset = 0;
    while (true) {
      const { data, error } = await admin.storage.from(BUCKET).list(folder, {
        limit: PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw error;
      const entries = data ?? [];
      scanned += entries.length;

      for (const entry of entries) {
        const fullPath = folder ? folder + "/" + entry.name : entry.name;
        if (entry.id === null) {
          // Only traverse the expected user/listing UUID hierarchy.
          if (depth < 2 && UUID_ONLY.test(entry.name)) {
            await scanFolder(fullPath, depth + 1);
          }
          continue;
        }
        if (!QUARANTINE_PATH.test(fullPath)) continue;

        const createdAt = entry.created_at ?? entry.updated_at;
        if (!createdAt) continue;
        const timestamp = Date.parse(createdAt);
        if (Number.isFinite(timestamp) && timestamp < cutoff) {
          candidates.push(fullPath);
        }
      }

      if (entries.length < PAGE_SIZE) break;
      offset += entries.length;
    }
  }

  try {
    await scanFolder("");
    let deleted = 0;
    for (let index = 0; index < candidates.length; index += 100) {
      const batch = candidates.slice(index, index + 100);
      const { error } = await admin.storage.from(BUCKET).remove(batch);
      if (error) throw error;
      deleted += batch.length;
    }

    return jsonResponse({
      success: true,
      scanned,
      expiredFound: candidates.length,
      deleted,
      retentionHours: 24,
    });
  } catch (error) {
    console.error("Échec du nettoyage des vidéos temporaires:", error instanceof Error ? error.message : "erreur inconnue");
    return jsonResponse({ error: "Le nettoyage des fichiers temporaires a échoué." }, 500);
  }
});
