import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../../lib/server/sociality-storage.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const OBJECTIVES = new Set(["visibility", "profile", "content", "traffic"]);

function cleanObject(value, allowedKeys, maxBytes) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries = Object.entries(value).filter(([key]) => allowedKeys.has(key)).slice(0, 20);
  const output = Object.fromEntries(entries);
  return JSON.stringify(output).length <= maxBytes ? output : null;
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT id,name,objective,budget_minor,currency,starts_at,ends_at,audience,creative,status,created_at,updated_at
           FROM public.sociality_ad_campaigns WHERE owner_id=$1 ORDER BY updated_at DESC LIMIT 100`, [user.id]);
      return json({ ok: true, campaigns: result.rows, deliveryEnabled: false,
        notice: "Les campagnes sont stockées en préparation. La diffusion et la facturation ne sont pas activées." });
    });
  } catch (error) {
    console.error("SOCIALITY_AD_CAMPAIGNS_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Campagnes indisponibles. Vérifie la migration V51." }, 503);
  }
}

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Campagne invalide." }, 400); }
  const name = String(body?.name || "").trim().replace(/\s+/g, " ").slice(0, 100);
  const objective = String(body?.objective || "visibility");
  const budgetMinor = Number(body?.budgetMinor ?? 0);
  const currency = ["XAF", "EUR", "USD"].includes(String(body?.currency || "XAF").toUpperCase()) ? String(body?.currency || "XAF").toUpperCase() : "XAF";
  const audience = cleanObject(body?.audience, new Set(["region", "language", "interests"]), 3000);
  const creative = cleanObject(body?.creative, new Set(["postId", "profilePath", "headline", "description"]), 5000);
  if (name.length < 3 || !OBJECTIVES.has(objective) || !Number.isSafeInteger(budgetMinor) || budgetMinor < 0 || budgetMinor > 100_000_000 || audience === null || creative === null) {
    return json({ ok: false, error: "Vérifie le nom, l'objectif, le budget et les paramètres de la campagne." }, 400);
  }
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `INSERT INTO public.sociality_ad_campaigns(id,owner_id,name,objective,budget_minor,currency,audience,creative,status)
         VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,'draft')
         RETURNING id,name,objective,budget_minor,currency,audience,creative,status,created_at,updated_at`,
        [randomUUID(), user.id, name, objective, budgetMinor, currency, JSON.stringify(audience), JSON.stringify(creative)]);
      return json({ ok: true, campaign: result.rows[0], deliveryEnabled: false }, 201);
    });
  } catch (error) {
    console.error("SOCIALITY_AD_CAMPAIGN_CREATE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "La campagne n'a pas pu être enregistrée." }, 503);
  }
}
