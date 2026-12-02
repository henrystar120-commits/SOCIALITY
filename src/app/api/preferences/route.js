import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_NAMES = new Set([
  "Accueil", "Découvrir", "Profil", "Messages", "Réels", "Paramètres",
  "Personnalisation", "Studio vidéo", "Creator Space", "Centre", "Brouillons",
  "Enregistrés", "Sociality Premium",
]);
const PAGE_BACKGROUNDS = new Set(["default", "mist", "surface", "contrast"]);
const HEX = /^#[0-9a-f]{6}$/i;
const MEDIA_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const cleanPalette = (value) => {
  const source = isObject(value) ? value : {};
  return {
    page: hex(source.page, "#08090b"),
    surface: hex(source.surface, "#15191f"),
    raised: hex(source.raised, "#1c2128"),
    text: hex(source.text, "#f8f9fa"),
    muted: hex(source.muted, "#a3a9b2"),
    border: hex(source.border, "#292f38"),
    icon: hex(source.icon, "#e8e8e8"),
    button: hex(source.button, "#f8f9fa"),
    buttonText: hex(source.buttonText, "#08090b"),
    active: hex(source.active, "#a78bfa"),
    separator: hex(source.separator, "#292f38"),
  };
};
const cleanWallpaperAdjustments = (value) => {
  const source = isObject(value) ? value : {};
  return {
    x: clamp(source.x, 0, 100, 50),
    y: clamp(source.y, 0, 100, 50),
    scale: clamp(source.scale, 100, 180, 100),
    rotation: clamp(source.rotation, -180, 180, 0),
    brightness: clamp(source.brightness, 40, 140, 100),
    contrast: clamp(source.contrast, 50, 160, 100),
    saturation: clamp(source.saturation, 0, 180, 100),
    opacity: clamp(source.opacity, 20, 100, 100),
    blur: clamp(source.blur, 0, 12, 0),
    overlay: clamp(source.overlay, 0, 75, 18),
  };
};
const clamp = (value, min, max, fallback) => Number.isFinite(Number(value))
  ? Math.min(max, Math.max(min, Number(value)))
  : fallback;
const hex = (value, fallback) => typeof value === "string" && HEX.test(value) ? value.toLowerCase() : fallback;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function cleanProfileAppearance(value) {
  const source = isObject(value) ? value : {};
  const cleanCrop = (input) => {
    const crop = isObject(input) ? input : {};
    return { x: clamp(crop.x, 0, 100, 50), y: clamp(crop.y, 0, 100, 50), scale: clamp(crop.scale, 100, 160, 100) };
  };
  return {
    layout: ["classic", "spotlight", "minimal"].includes(source.layout) ? source.layout : "classic",
    surface: ["soft", "glass", "graphite"].includes(source.surface) ? source.surface : "soft",
    accent: hex(source.accent, "#8f8f8f"),
    showBio: source.showBio !== false,
    showStats: source.showStats !== false,
    avatarCrop: cleanCrop(source.avatarCrop),
    bannerCrop: cleanCrop(source.bannerCrop),
  };
}

function cleanSavedTheme(value, index) {
  if (!isObject(value)) return null;
  const wallpaperServerMediaId = typeof value.wallpaperServerMediaId === "string" && MEDIA_ID.test(value.wallpaperServerMediaId)
    ? value.wallpaperServerMediaId : "";
  const requestedWallpaperStyle = ["neutral", "crown", "city", "minimal", "night", "blue-depth", "golden-hour", "cyber-night", "design", "custom"].includes(value.wallpaperStyle) ? value.wallpaperStyle : "neutral";
  const pageBackgrounds = isObject(value.pageBackgrounds)
    ? Object.fromEntries(Object.entries(value.pageBackgrounds).filter(([page, preset]) => PAGE_NAMES.has(page) && PAGE_BACKGROUNDS.has(preset)))
    : {};
  const profileAppearance = cleanProfileAppearance(value.profileAppearance);
  return {
    id: String(value.id || `theme-${index + 1}`).slice(0, 80),
    name: String(value.name || `Thème ${index + 1}`).trim().slice(0, 40) || `Thème ${index + 1}`,
    themePreference: ["auto", "light", "dark"].includes(value.themePreference) ? value.themePreference : "dark",
    wallpaperTone: ["auto", "light", "dark"].includes(value.wallpaperTone) ? value.wallpaperTone : "dark",
    wallpaperStyle: requestedWallpaperStyle === "custom" && wallpaperServerMediaId ? "custom" : (requestedWallpaperStyle === "custom" ? "neutral" : requestedWallpaperStyle),
    wallpaperServerMediaId,
    wallpaperMediaType: wallpaperServerMediaId ? "image" : "",
    wallpaperScope: value.wallpaperScope === "section" ? "section" : "global",
    wallpaperTargetPage: PAGE_NAMES.has(value.wallpaperTargetPage) ? value.wallpaperTargetPage : "Accueil",
    wallpaperAdjustments: cleanWallpaperAdjustments(value.wallpaperAdjustments),
    appearancePalette: cleanPalette(value.appearancePalette),
    appearancePaletteEnabled: value.appearancePaletteEnabled === true,
    fontFamily: ["system", "manrope", "arial", "editorial", "mono"].includes(value.fontFamily) ? value.fontFamily : "manrope",
    fontScale: clamp(value.fontScale, 90, 115, 100),
    buttonRadius: clamp(value.buttonRadius, 0, 24, 14),
    wallpaperPattern: String(value.wallpaperPattern || "orbits").slice(0, 32),
    wallpaperColorA: hex(value.wallpaperColorA, "#f1f1f1"),
    wallpaperColorB: hex(value.wallpaperColorB, "#c8c8c8"),
    wallpaperDetectedTone: ["light", "dark"].includes(value.wallpaperDetectedTone) ? value.wallpaperDetectedTone : "dark",
    ledColor: hex(value.ledColor, "#bdbdbd"),
    ledIntensity: ["low", "medium", "high"].includes(value.ledIntensity) ? value.ledIntensity : "medium",
    ledEnabled: value.ledEnabled !== false,
    accentColor: hex(value.accentColor, "#8f8f8f"),
    navGlassOpacity: clamp(value.navGlassOpacity, 38, 88, 64),
    navGlassBlur: clamp(value.navGlassBlur, 12, 40, 28),
    uiDensity: ["compact", "comfortable", "spacious"].includes(value.uiDensity) ? value.uiDensity : "comfortable",
    fontStyle: ["system", "rounded", "editorial"].includes(value.fontStyle) ? value.fontStyle : "system",
    cardRadius: clamp(value.cardRadius, 14, 30, 22),
    pageBackgrounds,
    profileAppearance,
    createdAt: Number.isFinite(Number(value.createdAt)) ? Number(value.createdAt) : Date.now(),
  };
}

function cleanPreferences(value) {
  if (!isObject(value)) throw new TypeError("Les préférences doivent être un objet.");
  const pageBackgrounds = isObject(value.pageBackgrounds)
    ? Object.fromEntries(Object.entries(value.pageBackgrounds).filter(([page, preset]) => PAGE_NAMES.has(page) && PAGE_BACKGROUNDS.has(preset)))
    : {};
  const savedThemes = Array.isArray(value.savedThemes)
    ? value.savedThemes.slice(0, 30).map(cleanSavedTheme).filter(Boolean)
    : [];
  const wallpaperServerMediaId = typeof value.wallpaperServerMediaId === "string" && MEDIA_ID.test(value.wallpaperServerMediaId)
    ? value.wallpaperServerMediaId : "";
  const requestedWallpaperStyle = ["neutral", "crown", "city", "minimal", "night", "blue-depth", "golden-hour", "cyber-night", "design", "custom"].includes(value.wallpaperStyle) ? value.wallpaperStyle : "neutral";
  return {
    schemaVersion: 1,
    themePreference: ["auto", "light", "dark"].includes(value.themePreference) ? value.themePreference : "dark",
    wallpaperTone: ["auto", "light", "dark"].includes(value.wallpaperTone) ? value.wallpaperTone : "dark",
    wallpaperStyle: requestedWallpaperStyle === "custom" && wallpaperServerMediaId ? "custom" : (requestedWallpaperStyle === "custom" ? "neutral" : requestedWallpaperStyle),
    wallpaperServerMediaId,
    wallpaperMediaType: wallpaperServerMediaId ? "image" : "",
    wallpaperScope: value.wallpaperScope === "section" ? "section" : "global",
    wallpaperTargetPage: PAGE_NAMES.has(value.wallpaperTargetPage) ? value.wallpaperTargetPage : "Accueil",
    wallpaperAdjustments: cleanWallpaperAdjustments(value.wallpaperAdjustments),
    appearancePalette: cleanPalette(value.appearancePalette),
    appearancePaletteEnabled: value.appearancePaletteEnabled === true,
    fontFamily: ["system", "manrope", "arial", "editorial", "mono"].includes(value.fontFamily) ? value.fontFamily : "manrope",
    fontScale: clamp(value.fontScale, 90, 115, 100),
    buttonRadius: clamp(value.buttonRadius, 0, 24, 14),
    wallpaperPattern: String(value.wallpaperPattern || "orbits").slice(0, 32),
    wallpaperColorA: hex(value.wallpaperColorA, "#f1f1f1"),
    wallpaperColorB: hex(value.wallpaperColorB, "#c8c8c8"),
    wallpaperDetectedTone: ["light", "dark"].includes(value.wallpaperDetectedTone) ? value.wallpaperDetectedTone : "dark",
    ledColor: hex(value.ledColor, "#bdbdbd"),
    ledIntensity: ["low", "medium", "high"].includes(value.ledIntensity) ? value.ledIntensity : "medium",
    ledEnabled: value.ledEnabled !== false,
    accentColor: hex(value.accentColor, "#8f8f8f"),
    navGlassOpacity: clamp(value.navGlassOpacity, 38, 88, 64),
    navGlassBlur: clamp(value.navGlassBlur, 12, 40, 28),
    uiDensity: ["compact", "comfortable", "spacious"].includes(value.uiDensity) ? value.uiDensity : "comfortable",
    fontStyle: ["system", "rounded", "editorial"].includes(value.fontStyle) ? value.fontStyle : "system",
    cardRadius: clamp(value.cardRadius, 14, 30, 22),
    pageBackgrounds,
    profileAppearance: cleanProfileAppearance(value.profileAppearance),
    algoInterests: Array.isArray(value.algoInterests)
      ? [...new Set(value.algoInterests.filter((item) => ["Lifestyle", "Créativité", "Technologie", "Gaming", "Sport", "Musique", "Voyage"].includes(item)))].slice(0, 7)
      : [],
    algoUsageStyle: ["explorer", "creator", "community", "observer"].includes(value.algoUsageStyle) ? value.algoUsageStyle : "explorer",
    algoOnboardingComplete: value.algoOnboardingComplete === true,
    savedThemes,
  };
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT appearance_preferences, appearance_revision, appearance_updated_at
           FROM sociality_users WHERE id = $1 LIMIT 1`,
        [user.id],
      );
      const row = result.rows[0];
      if (!row) return json({ ok: false, error: "Compte introuvable." }, 404);
      const storedPreferences = row.appearance_preferences || {};
      return json({
        ok: true,
        initialized: isObject(storedPreferences) && Object.keys(storedPreferences).length > 0,
        preferences: cleanPreferences(storedPreferences),
        revision: Number(row.appearance_revision || 1),
        updatedAt: row.appearance_updated_at || null,
      });
    });
  } catch (error) {
    console.error("SOCIALITY_PREFERENCES_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703" || error?.code === "42P01"
      ? "La migration consolidée V35 des préférences synchronisées doit être appliquée dans Neon."
      : "Préférences momentanément indisponibles." }, 503);
  }
}

export async function PUT(request) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 64 * 1024) {
    return json({ ok: false, error: "La requête de préférences est trop volumineuse." }, 413);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Données de préférences invalides." }, 400);
  }
  if (!isObject(body) || !Number.isSafeInteger(Number(body.revision)) || Number(body.revision) < 1) {
    return json({ ok: false, error: "Version de préférences invalide." }, 400);
  }
  let preferences;
  try {
    preferences = cleanPreferences(body.preferences);
    if (Buffer.byteLength(JSON.stringify(preferences), "utf8") > 48 * 1024) {
      return json({ ok: false, error: "Les préférences dépassent la taille autorisée." }, 413);
    }
  } catch {
    return json({ ok: false, error: "Format de préférences invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      await client.query("BEGIN");
      try {
        const current = await client.query(
          `SELECT appearance_preferences, appearance_revision, appearance_updated_at
             FROM sociality_users WHERE id = $1 FOR UPDATE`,
          [user.id],
        );
        const row = current.rows[0];
        if (!row) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Compte introuvable." }, 404);
        }
        const currentRevision = Number(row.appearance_revision || 1);
        if (currentRevision !== Number(body.revision)) {
          await client.query("COMMIT");
          return json({
            ok: false,
            conflict: true,
            error: "Une version plus récente de tes préférences existe sur un autre appareil.",
            preferences: cleanPreferences(row.appearance_preferences || {}),
            revision: currentRevision,
            updatedAt: row.appearance_updated_at || null,
          }, 409);
        }
        // A preferences payload may only reference media owned by this account.
        // Missing/deleted/foreign media references are downgraded safely to the stock wallpaper.
        const mediaReferences = [preferences.wallpaperServerMediaId, ...preferences.savedThemes.map((theme) => theme.wallpaperServerMediaId)].filter(Boolean);
        if (mediaReferences.length) {
          const ownedMedia = await client.query(
            `SELECT id FROM sociality_user_media WHERE owner_id = $1 AND id = ANY($2::text[])`,
            [String(user.id), [...new Set(mediaReferences)]],
          );
          const ownedIds = new Set(ownedMedia.rows.map((item) => String(item.id)));
          if (preferences.wallpaperServerMediaId && !ownedIds.has(preferences.wallpaperServerMediaId)) {
            preferences.wallpaperServerMediaId = "";
            preferences.wallpaperMediaType = "";
            if (preferences.wallpaperStyle === "custom") preferences.wallpaperStyle = "neutral";
          }
          preferences.savedThemes = preferences.savedThemes.map((theme) => {
            if (!theme.wallpaperServerMediaId || ownedIds.has(theme.wallpaperServerMediaId)) return theme;
            return { ...theme, wallpaperServerMediaId: "", wallpaperMediaType: "", wallpaperStyle: theme.wallpaperStyle === "custom" ? "neutral" : theme.wallpaperStyle };
          });
        }
        const updated = await client.query(
          `UPDATE sociality_users
              SET appearance_preferences = $1::jsonb,
                  appearance_revision = appearance_revision + 1,
                  appearance_updated_at = NOW(),
                  updated_at = NOW()
            WHERE id = $2
            RETURNING appearance_preferences, appearance_revision, appearance_updated_at`,
          [JSON.stringify(preferences), user.id],
        );
        await client.query("COMMIT");
        const saved = updated.rows[0];
        return json({
          ok: true,
          preferences: cleanPreferences(saved.appearance_preferences || {}),
          revision: Number(saved.appearance_revision),
          updatedAt: saved.appearance_updated_at,
        });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_PREFERENCES_PUT_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703" || error?.code === "42P01"
      ? "La migration consolidée V35 des préférences synchronisées doit être appliquée dans Neon."
      : "Synchronisation impossible pour le moment." }, 503);
  }
}
