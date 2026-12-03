import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isPrivateInferenceUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const privateHost = host === "localhost" || host === "127.0.0.1" || host === "::1"
      || host.endsWith(".internal") || host.endsWith(".local")
      || /^10(?:\.\d{1,3}){3}$/.test(host)
      || /^192\.168(?:\.\d{1,3}){2}$/.test(host)
      || /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}$/.test(host);
    return privateHost && (url.protocol === "https:" || url.protocol === "http:")
      && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const baseUrl = String(process.env.ALGO_INFERENCE_URL || "").trim().replace(/\/$/, "");
      const token = String(process.env.ALGO_INFERENCE_TOKEN || "").trim();
      if (!baseUrl && !token) {
        return json({ ok: true, configured: false, modelReady: false, engine: "ALGO CORE FALLBACK", state: "not_configured", modelVersion: null });
      }
      if (!baseUrl || !token || !isPrivateInferenceUrl(baseUrl)) {
        return json({ ok: true, configured: true, modelReady: false, engine: "ALGO CORE FALLBACK", state: "misconfigured", modelVersion: null });
      }
      try {
        const response = await fetch(`${baseUrl}/health`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data?.ok !== true) {
          return json({ ok: true, configured: true, modelReady: false, engine: "ALGO CORE FALLBACK", state: "unavailable", modelVersion: null });
        }
        return json({
          ok: true,
          configured: true,
          modelReady: data.model_ready === true,
          engine: data.model_ready === true ? "ALGO NATIVE TRANSFORMER" : "ALGO CORE FALLBACK",
          state: data.model_ready === true ? "ready" : "architecture_only",
          modelVersion: data.model_ready === true ? String(data.model_version || "unknown").slice(0, 80) : null,
          device: String(data.device || "unknown").slice(0, 20),
          parameters: Number.isSafeInteger(data.parameters) ? data.parameters : 0,
          checkpointStep: Number.isSafeInteger(data.checkpoint_step) ? data.checkpoint_step : 0,
        });
      } catch {
        return json({ ok: true, configured: true, modelReady: false, engine: "ALGO CORE FALLBACK", state: "unreachable", modelVersion: null });
      }
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_STATUS_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "État d'ALGO indisponible." }, 503);
  }
}
