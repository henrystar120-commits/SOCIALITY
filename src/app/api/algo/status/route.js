import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { getAlgoQwenStatus } from "../../../../lib/algo/qwen-provider.js";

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

      const qwen = getAlgoQwenStatus();
      if (qwen.selected) {
        const preferenceResult = await client.query(
          `SELECT preferences FROM sociality_algo_preferences WHERE user_id = $1`, [user.id],
        );
        const userConsented = preferenceResult.rows[0]?.preferences?.qwenProviderEnabled === true;
        const messages = {
          configured_not_probed: userConsented
            ? "Qwen est configuré. La première réponse vérifiera réellement le service ; aucun appel payant n'est lancé par cet écran."
            : "Qwen est prêt. Active-le dans les réglages ALGO pour autoriser l'envoi de tes messages au fournisseur externe.",
          missing_api_key: "Ajoute QWEN_API_KEY dans les variables serveur pour activer ALGO + Qwen.",
          invalid_base_url: "QWEN_BASE_URL doit être une URL HTTPS Model Studio compatible et autorisée.",
          invalid_model: "Le nom du modèle Qwen configuré n'est pas valide.",
          invalid_provider: "ALGO_PROVIDER doit être auto, qwen, native ou local.",
        };
        return json({
          ok: true,
          configured: qwen.configured,
          modelReady: qwen.configured,
          provider: "qwen",
          engine: qwen.configured ? (userConsented ? "ALGO + QWEN3" : "Qwen prêt · accord requis") : "ALGO · Qwen à configurer",
          state: qwen.state,
          modelVersion: qwen.model,
          connectionVerified: false,
          userConsentRequired: true,
          userConsented,
          activeForUser: qwen.configured && userConsented,
          memoriesSharedWithProvider: qwen.memoriesSharedWithProvider,
          notice: messages[qwen.state] || "Configuration Qwen non valide.",
        });
      }

      const baseUrl = String(process.env.ALGO_INFERENCE_URL || "").trim().replace(/\/$/, "");
      const token = String(process.env.ALGO_INFERENCE_TOKEN || "").trim();
      if (!baseUrl && !token) {
        return json({ ok: true, configured: false, modelReady: false, provider: "local", engine: "ALGO CORE", state: "local_core", modelVersion: null });
      }
      if (!baseUrl || !token || !isPrivateInferenceUrl(baseUrl)) {
        return json({ ok: true, configured: true, modelReady: false, provider: "native", engine: "ALGO CORE", state: "misconfigured", modelVersion: null });
      }
      try {
        const response = await fetch(`${baseUrl}/health`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data?.ok !== true) {
          return json({ ok: true, configured: true, modelReady: false, provider: "native", engine: "ALGO CORE", state: "unavailable", modelVersion: null });
        }
        return json({
          ok: true,
          configured: true,
          modelReady: data.model_ready === true,
          provider: "native",
          engine: data.model_ready === true ? "ALGO NATIVE TRANSFORMER" : "ALGO CORE",
          state: data.model_ready === true ? "ready" : "architecture_only",
          modelVersion: data.model_ready === true ? String(data.model_version || "unknown").slice(0, 80) : null,
          device: String(data.device || "unknown").slice(0, 20),
          parameters: Number.isSafeInteger(data.parameters) ? data.parameters : 0,
          checkpointStep: Number.isSafeInteger(data.checkpoint_step) ? data.checkpoint_step : 0,
        });
      } catch {
        return json({ ok: true, configured: true, modelReady: false, provider: "native", engine: "ALGO CORE", state: "unreachable", modelVersion: null });
      }
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_STATUS_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "État d'ALGO indisponible." }, 503);
  }
}
