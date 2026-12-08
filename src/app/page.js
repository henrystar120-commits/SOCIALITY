"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { socialityRequest, mapServerUser, mapServerPost, mapServerStory, mapServerConversation, mapServerMessage } from "../lib/client/sociality-api.js";
import VideoStudioPro from "./video-studio-pro.jsx";
import PhotoEditor from "./photo-editor.jsx";
import SocialityReelVideo from "./sociality-reel-video.jsx";
import { IdentityBadgeList, IdentityTypePill } from "./sociality-identity.jsx";
import { ACCOUNT_TYPES, SUBSCRIPTION_TIERS, IDENTITY_BADGES } from "../lib/sociality-identity.js";
import SocialityAlgoLab from "./sociality-algo-lab.jsx";
import { BUILTIN_ALGO_KNOWLEDGE, createAlgoReply, ALGO_CORE_VERSION } from "../lib/algo/core.js";

const STORAGE_KEY = "sociality-the-new-universe-v1";

function describeStorageUploadResponse(xhr) {
  const raw = String(xhr?.responseText || "").slice(0, 6000);
  if (!raw) return "";
  const code = raw.match(/<Code>\s*([^<]+)\s*<\/Code>/i)?.[1]?.trim();
  const message = raw.match(/<Message>\s*([^<]+)\s*<\/Message>/i)?.[1]?.trim();
  if (code || message) return [code, message].filter(Boolean).join(" — ").slice(0, 260);
  return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
}

const LEGACY_STORAGE_KEYS = ["fayvs-social-demo-v3", "sociality-universe-v4"];
const ACTIVE_ACCOUNT_KEY = "sociality-active-account-v1";
const LEGACY_SAMPLE_ACCOUNT_IDS = new Set(["maya", "noah", "lina", "adam", "sara", "ethan", "ines", "studio-team"]);
const LEGACY_SAMPLE_ACCOUNT_HANDLES = new Set(["@maya.r", "@noah.frames", "@lina.jpg", "@adam.wav", "@sarahcreates", "@ethan.jpg", "@ines.studio"]);
const LEGACY_SAMPLE_POST_IDS = new Set(["101", "102", "103", "104"]);
const LEGACY_SAMPLE_STORY_IDS = new Set(["story-maya", "story-noah", "story-lina", "story-adam", "story-sara"]);
const LEGACY_SAMPLE_REEL_IDS = new Set(["r1", "r2", "r3", "r4", "r5", "r6", "r7"]);
const LEGACY_SAMPLE_COMMUNITY_IDS = new Set(["com-design", "com-foot", "com-tech"]);
const LEGACY_SAMPLE_EVENT_IDS = new Set(["event-1"]);
const LEGACY_SAMPLE_LABELS = new Set(["maya", "noah", "lina", "adam", "sara", "sarah", "ethan", "ines", "studio-team", "studio créatif"]);

const isLegacySampleAccount = (entry) => {
  if (!entry) return false;
  const value = typeof entry === "string" ? entry.trim().toLowerCase() : "";
  if (value) return LEGACY_SAMPLE_ACCOUNT_IDS.has(value) || LEGACY_SAMPLE_ACCOUNT_HANDLES.has(value) || LEGACY_SAMPLE_LABELS.has(value);
  const id = String(entry.id || "").trim().toLowerCase();
  const handle = String(entry.handle || "").trim().toLowerCase();
  // Stable ids/handles take precedence: do not remove a real account merely
  // because its display name happens to be Maya, Noah, Sarah, etc.
  if (id || handle) return LEGACY_SAMPLE_ACCOUNT_IDS.has(id) || LEGACY_SAMPLE_ACCOUNT_HANDLES.has(handle);
  const name = String(entry.name || entry.nickname || "").trim().toLowerCase();
  return LEGACY_SAMPLE_LABELS.has(name);
};
const isLegacySamplePost = (entry) => {
  if (!entry) return false;
  const rawId = String(entry.id || "").trim().toLowerCase();
  const canonicalId = rawId.replace(/^post-/, "");
  return LEGACY_SAMPLE_POST_IDS.has(canonicalId) || isLegacySampleAccount(entry.author) ||
    isLegacySampleAccount(entry.authorId) || isLegacySampleAccount(entry.authorHandle);
};
const isLegacySampleStory = (entry) => Boolean(entry && (
  LEGACY_SAMPLE_STORY_IDS.has(String(entry.id || "").toLowerCase()) || isLegacySampleAccount(entry) ||
  isLegacySampleAccount(entry.author) || isLegacySampleAccount(entry.authorId) || isLegacySampleAccount(entry.personId)
));
const isLegacySampleReelKey = (key) => {
  const value = String(key || "").toLowerCase();
  return LEGACY_SAMPLE_REEL_IDS.has(value) || LEGACY_SAMPLE_REEL_IDS.has(value.replace(/^post-/, ""));
};
const stripLegacySampleMap = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value || {};
  return Object.fromEntries(Object.entries(value).filter(([key]) => {
    const normalized = String(key).trim().toLowerCase();
    const canonical = normalized.replace(/^post-/, "");
    return !LEGACY_SAMPLE_ACCOUNT_IDS.has(normalized) && !LEGACY_SAMPLE_ACCOUNT_HANDLES.has(normalized) &&
      !LEGACY_SAMPLE_POST_IDS.has(canonical) && !isLegacySampleReelKey(normalized);
  }));
};

const currentUser = {
  id: "me",
  name: "Mon profil",
  handle: "",
  nickname: "",
  avatar: "",
  bio: "",
};

const categories = ["Tout", "Lifestyle", "Créativité", "Technologie", "Gaming", "Sport", "Musique", "Voyage"];
const normalizeProfileLinksText = (value) => String(value ?? "")
  .replace(/\r\n?/g, "\n")
  .replace(/\\r\\n|\\n|\\r/g, "\n")
  .replace(/[\u2028\u2029]/g, "\n")
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean)
  .join("\n");
const profileLinksToDraft = (links) => normalizeProfileLinksText(
  (Array.isArray(links) ? links : []).map((item) => item?.url || "").join("\n"),
);

const PROFILE_PRIVACY_FIELDS_UI = [
  ["display_name", "Nom affiché"], ["username", "Nom d’utilisateur"], ["avatar", "Photo de profil"],
  ["banner", "Photo de couverture"], ["bio", "Biographie"], ["education", "Établissement scolaire"],
  ["profession", "Profession"], ["location", "Localisation"], ["contacts", "Coordonnées"],
  ["links", "Liens externes"], ["account_type", "Type de compte"], ["stats", "Statistiques"],
  ["followers_list", "Liste des abonnés"], ["following_list", "Liste des abonnements"],
  ["posts", "Publications"], ["activity", "Activité"],
];
const PROFILE_PRIVACY_LEVELS = [
  ["public", "Public"], ["followers", "Abonnés"], ["friends", "Amis"], ["private", "Privé"],
];

const APPEARANCE_PAGE_OPTIONS = [
  "Accueil", "Découvrir", "Profil", "Messages", "Réels", "Paramètres",
  "Personnalisation", "Studio vidéo", "Creator Space", "Centre", "Brouillons",
  "Enregistrés", "Sociality Premium", "Publicité",
];
const PAGE_BACKGROUND_PRESETS = [
  { id: "default", label: "Hérité du thème", light: "#F3F4F5", dark: "#08090B", hint: "Utilise le fond global" },
  { id: "mist", label: "Brume", light: "#EAECF0", dark: "#101216", hint: "Gris doux" },
  { id: "surface", label: "Surface", light: "#F7F8FA", dark: "#15191F", hint: "Neutre et discret" },
  { id: "contrast", label: "Graphite", light: "#E1E4E9", dark: "#1C2128", hint: "Contraste plus marqué" },
];
const DEFAULT_PROFILE_APPEARANCE = {
  layout: "classic", surface: "soft", accent: "#8F8F8F", showBio: true, showStats: true,
  avatarCrop: { x: 50, y: 50, scale: 100 },
  bannerCrop: { x: 50, y: 50, scale: 100 },
};
const DEFAULT_WALLPAPER_ADJUSTMENTS = {
  x: 50, y: 50, scale: 100, rotation: 0, brightness: 100, contrast: 100,
  saturation: 100, opacity: 100, blur: 0, overlay: 18,
};
const DEFAULT_APPEARANCE_PALETTE = {
  page: "#08090B", surface: "#15191F", raised: "#1C2128",
  text: "#F8F9FA", muted: "#A3A9B2", border: "#292F38",
  icon: "#E8E8E8", button: "#F8F9FA", buttonText: "#08090B",
  active: "#A78BFA", separator: "#292F38",
};
const APPEARANCE_FONT_FAMILIES = {
  system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  manrope: '"Manrope", "Avenir Next", system-ui, sans-serif',
  arial: 'Arial, Helvetica, sans-serif',
  editorial: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
};

function getHexRgb(hex) {
  const clean = String(hex || "").replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  return [0, 2, 4].map((offset) => parseInt(clean.slice(offset, offset + 2), 16) / 255);
}
function getRelativeLuminance(rgb) {
  const linear = rgb.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
function getContrastRatio(first, second) {
  const a = getHexRgb(first), b = getHexRgb(second);
  if (!a || !b) return 1;
  const la = getRelativeLuminance(a), lb = getRelativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function sanitizeProfileCrop(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const clamp = (input, min, max, fallback) => {
    const number = Number(input);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
  };
  return {
    x: clamp(source.x, 0, 100, 50),
    y: clamp(source.y, 0, 100, 50),
    scale: clamp(source.scale, 100, 160, 100),
  };
}

const algoFacePresets = [
  { id: "auto", label: "Auto", face: "(｡•̀ᴗ-)✧", hint: "Selon le moment" },
  { id: "happy", label: "Joie", face: "(＾▽＾)", hint: "Souriant" },
  { id: "surprise", label: "Surprise", face: "(⊙_⊙)", hint: "Surpris" },
  { id: "curious", label: "Curieux", face: "(◕‿◕?)", hint: "Curiosité" },
  { id: "thinking", label: "Pensif", face: "(•̀ᴗ•́)", hint: "Réflexion" },
  { id: "writing", label: "Lecture", face: "(｡•́‿•̀｡)", hint: "À l'écoute" },
  { id: "speaking", label: "Parole", face: "(๑˃ᴗ˂)", hint: "Discussion" },
  { id: "satisfied", label: "Satisfait", face: "(づ｡◕‿‿◕｡)づ", hint: "Tout va bien" },
  { id: "confused", label: "Confus", face: "(・_・;)", hint: "À clarifier" },
  { id: "excited", label: "Enthousiaste", face: "(ﾉ◕ヮ◕)ﾉ", hint: "Énergie positive" },
  { id: "astonished", label: "Étonné", face: "(๑°o°๑)", hint: "Étonnement" },
  { id: "proud", label: "Fier", face: "(￣︶￣)", hint: "Fierté" },
  { id: "welcome", label: "Accueil", face: "(｡･ω･｡)ﾉ", hint: "Bienvenue" },
  { id: "sad", label: "Doux", face: "(｡•́︿•̀｡)", hint: "Tristesse légère" },
  { id: "sleep", label: "Sommeil", face: "(－_－) zzZ", hint: "En veille" },
  { id: "neutral", label: "Neutre", face: "(・ω・)", hint: "Expression calme" },
];

const initialStories = [];
const initialPosts = [];
const initialNotes = [];
let activeSocialityFeedVideo = null;
const initialMessages = {};
// Premium inquiries use the authenticated SOCIALITY support workflow; no personal phone number is published.

const iconPaths = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
  explore: <><circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.2 5.4-5.4 2.2 2.2-5.4 5.4-2.2Z"/></>,
  play: <path d="m9 6 10 6-10 6V6Z"/>,
  message: <><path d="M21 11.5a8.4 8.4 0 0 1-8.8 8.4 9.5 9.5 0 0 1-4-.9L3 20l1.2-4.4a8 8 0 0 1-.9-3.8A8.4 8.4 0 0 1 12 3.5a8.4 8.4 0 0 1 9 8Z"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/></>,
  bookmark: <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z"/>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  heart: <path d="M20.8 8.8c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11a4.7 4.7 0 0 1 8.8-2.2 4.7 4.7 0 0 1 8.8 2.2Z"/>,
  comment: <path d="M20 11.5a7.5 7.5 0 0 1-7.8 7.5 8.5 8.5 0 0 1-3.6-.8L4 20l1.1-4a7.2 7.2 0 0 1-.8-3.5A7.5 7.5 0 0 1 12 5a7.5 7.5 0 0 1 8 6.5Z"/>,
  share: <><path d="M12 16V4m-4 4 4-4 4 4"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></>,
  download: <><path d="M12 3v12m-4-4 4 4 4-4"/><path d="M4 17v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></>,
  video: <><rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3"/></>,
  send: <><path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/></>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  crown: <><path d="m3 8 4.3 3.2L12 5l4.7 6.2L21 8l-2 11H5L3 8Z"/><path d="M5 22h14"/><path d="m18.5 3 .3 1.1L20 4.5l-1.2.4-.3 1.1-.4-1.1-1.1-.4 1.1-.4.4-1.1Z"/></>,
  users: <><path d="M16 20v-1.5a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4V20"/><circle cx="10" cy="7" r="3.5"/><path d="M20 20v-1.5a4 4 0 0 0-3-3.9M16 3.7a3.5 3.5 0 0 1 0 6.7"/></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  hash: <><path d="M5 9h14M4 15h14M10 3 8 21M16 3l-2 18"/></>,
  spark: <><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
  chevronDown: <path d="m6 9 6 6 6-6"/>,
  chart: <><path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 5-7"/></>,
  back: <><path d="m15 18-6-6 6-6"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
  moon: <path d="M20.8 14.2A8.7 8.7 0 0 1 9.8 3.2 9 9 0 1 0 20.8 14.2Z"/>,
  monitor: <><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></>,
  edit: <><path d="m12 20 9-9-4-4-9 9-1 5 5-1Z"/><path d="m14 6 4 4"/></>,
  smile: <><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.6-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.9l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.6 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z" transform="translate(-1 -1) scale(1.08)"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3M8 17h6"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/><path d="M12 14v3"/></>,
  link: <><path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20l1.1-1.1"/></>,
  logout: <><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>,
  phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.35 1.9.68 2.8a2 2 0 0 1-.45 2.11L8.07 9.9a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.33 1.84.56 2.8.68A2 2 0 0 1 22 16.92Z"/>,
  videoCamera: <><rect x="3" y="5" width="13" height="14" rx="2.5"/><path d="m16 10 5-3v10l-5-3"/></>,
  pin: <><path d="m16 3 5 5-4 1-4 4-1 5-2-2-5 5-2-2 5-5-2-2 5-1 4-4 1-4Z"/></>,
  badge: <><path d="M12 2.8 14.7 5l3.5-.1.7 3.4 2.8 2.1-1.3 3.2.8 3.4-3.2 1.4-2 2.9-3.3-1.1-3.3 1.1-2-2.9-3.2-1.4.8-3.4-1.3-3.2 2.8-2.1.7-3.4 3.5.1L12 2.8Z"/><path d="m8.5 12.2 2.2 2.2 4.8-4.8"/></>,
  history: <><path d="M3 12a9 9 0 1 0 2.2-5.9L3 8"/><path d="M3 3v5h5M12 7v5l3.5 2"/></>,
  refresh: <><path d="M20 7v5h-5"/><path d="M4.8 9a7.5 7.5 0 0 1 12.5-3L20 8M4 17v-5h5"/><path d="M19.2 15a7.5 7.5 0 0 1-12.5 3L4 16"/></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M9 13h6"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></>,
  crop: <><path d="M6 3v12a3 3 0 0 0 3 3h12M18 21V9a3 3 0 0 0-3-3H3"/></>,
  music: <><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></>,
  sliders: <><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M2 14h4M10 8h4M18 16h4"/></>,
  type: <><path d="M4 6V4h16v2M12 4v16M8 20h8"/></>,
  wand: <><path d="m15 4 5 5M4 20l11-11M6 4v3M4.5 5.5h3M19 15v4M17 17h4"/></>,
  members: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1"/></>,
  align: <><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></>,
  volume: <><path d="M4 10v4h4l5 4V6l-5 4H4Z"/><path d="M17 9a5 5 0 0 1 0 6M19.5 6.5a9 9 0 0 1 0 11"/></>,
  volumeOff: <><path d="M4 10v4h4l5 4V6l-5 4H4Z"/><path d="m17 9 5 6m0-6-5 6"/></>,
  pause: <><path d="M8 5v14M16 5v14"/></>,
  expand: <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
};

function Icon({ name, size = 20, className = "" }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" shapeRendering="geometricPrecision" className={`sociality-slicon ${className}`} aria-hidden="true">{iconPaths[name] || iconPaths.grid}</svg>;
}

function Avatar({ person, size = "h-10 w-10", ring = false, online = false, imageStyle }) {
  const name = person?.nickname || person?.name || "Membre";
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "S";
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-full ${size} ${ring ? "bg-gradient-to-tr from-[#a78bfa] via-[#66c7ee] to-[#82c99a] p-[2px]" : ""}`}>
      {person?.avatar ? <img src={person.avatar} alt={name} loading="lazy" style={imageStyle} className={`h-full w-full rounded-full object-cover ${ring ? "border-2 border-white" : ""}`} /> : <span aria-label={name} className={`flex h-full w-full items-center justify-center rounded-full bg-[linear-gradient(145deg,#192b43,#293a5d_55%,#6d62a8)] text-[.36em] font-black tracking-wide text-white ${ring ? "border-2 border-white" : ""}`}>{initials}</span>}
      {online && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-400" />}
    </span>
  );
}


function formatVideoClock(value) {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

async function optimizeSocialityImageUpload(file) {
  if (!file || !String(file.type || "").startsWith("image/") || typeof createImageBitmap !== "function") return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    if (file.size <= 500 * 1024 && scale === 1) return file;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!blob || blob.type !== "image/webp" || blob.size < 16) return file;
    if (scale === 1 && blob.size >= file.size * 0.99) return file;
    const baseName = String(file.name || "sociality-image").replace(/\.[^.]+$/, "").slice(0, 100) || "sociality-image";
    return new File([blob], `${baseName}.webp`, { type: "image/webp", lastModified: Date.now() });
  } catch (error) {
    console.warn("SOCIALITY_IMAGE_OPTIMIZATION_SKIPPED", error?.name || "decode");
    return file;
  } finally {
    bitmap?.close?.();
  }
}

function SocialityFeedVideo({ src, fallbackSrc = "", title, filter = "none" }) {
  const stageRef = useRef(null);
  const videoRef = useRef(null);
  const sourceLoadedRef = useRef(false);
  const fallbackAttemptedRef = useRef(false);
  const mutedRef = useRef(true);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const ensureVideoSource = () => {
    const video = videoRef.current;
    if (!video || !src) return false;
    if (!sourceLoadedRef.current) {
      sourceLoadedRef.current = true;
      video.src = src;
      video.load();
    }
    return true;
  };

  useEffect(() => {
    const stage = stageRef.current;
    const video = videoRef.current;
    if (!stage || !video) return undefined;
    sourceLoadedRef.current = false;
    fallbackAttemptedRef.current = false;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const playWhenVisible = async () => {
      if (document.visibilityState !== "visible" || !ensureVideoSource()) return;
      if (activeSocialityFeedVideo && activeSocialityFeedVideo !== video) activeSocialityFeedVideo.pause();
      activeSocialityFeedVideo = video;
      video.muted = mutedRef.current;
      try { await video.play(); }
      catch {
        video.muted = true;
        mutedRef.current = true;
        setMuted(true);
        try { await video.play(); } catch { setPlaying(false); }
      }
    };
    const pauseIfInactive = () => {
      video.pause();
      if (activeSocialityFeedVideo === video) activeSocialityFeedVideo = null;
    };
    const observer = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
          const entry = entries[0];
          if (!entry) return;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.62 && !reducedMotion) void playWhenVisible();
          else pauseIfInactive();
        }, { threshold: [0, 0.25, 0.62, 0.85] })
      : null;

    observer?.observe(stage);
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        pauseIfInactive();
        return;
      }
      if (reducedMotion) return;
      const rect = stage.getBoundingClientRect();
      const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
      const visibleRatio = rect.height > 0 ? visibleHeight / rect.height : 0;
      if (visibleRatio >= 0.62) void playWhenVisible();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      pauseIfInactive();
    };
  }, [src, fallbackSrc]);

  const handleVideoError = () => {
    const video = videoRef.current;
    if (!video || !fallbackSrc || fallbackSrc === src || fallbackAttemptedRef.current) {
      setPlaying(false);
      return;
    }
    fallbackAttemptedRef.current = true;
    sourceLoadedRef.current = true;
    video.src = fallbackSrc;
    video.load();
    void video.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (!ensureVideoSource()) return;
      if (activeSocialityFeedVideo && activeSocialityFeedVideo !== video) activeSocialityFeedVideo.pause();
      activeSocialityFeedVideo = video;
      try { await video.play(); } catch { setPlaying(false); }
    } else {
      video.pause();
      if (activeSocialityFeedVideo === video) activeSocialityFeedVideo = null;
    }
  };

  const toggleSound = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    video.muted = nextMuted;
    setMuted(nextMuted);
  };

  const seek = (event) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const nextTime = (Number(event.target.value) / 100) * video.duration;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const openFullscreen = () => {
    const target = stageRef.current;
    const request = target?.requestFullscreen || target?.webkitRequestFullscreen;
    if (request) Promise.resolve(request.call(target)).catch(() => {});
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div ref={stageRef} className="sociality-feed-video-stage group" data-video-playing={playing ? "true" : "false"}>
      <video
        ref={videoRef}
        muted
        playsInline
        loop
        preload="none"
        decoding="async"
        disablePictureInPicture
        aria-label={title || "Vidéo publiée sur SOCIALITY"}
        controls={false}
        style={{ filter: filter || "none" }}
        className="sociality-feed-video"
        onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={handleVideoError}
      />
      <div className="sociality-feed-video-topline" aria-hidden="true">
        <span className="sociality-feed-video-label"><span/> VIDÉO</span>
        <span className="sociality-feed-video-loop-label">SOCIALITY · VIDEO</span>
      </div>
      {!playing && (
        <button type="button" onClick={togglePlayback} className="sociality-feed-video-play" aria-label="Lire la vidéo">
          <Icon name="play" size={26}/>
        </button>
      )}
      <div className="sociality-feed-video-controls">
        <button type="button" onClick={togglePlayback} className="sociality-feed-video-control" aria-label={playing ? "Mettre en pause" : "Lire la vidéo"}>
          <Icon name={playing ? "pause" : "play"} size={16}/>
        </button>
        <span className="sociality-feed-video-time">{formatVideoClock(currentTime)}</span>
        <input
          type="range"
          min="0"
          max="100"
          step="0.1"
          value={progress}
          onChange={seek}
          className="sociality-feed-video-progress"
          style={{ "--video-progress": `${progress}%` }}
          aria-label="Position dans la vidéo"
        />
        <span className="sociality-feed-video-time">{formatVideoClock(duration)}</span>
        <button type="button" onClick={toggleSound} className="sociality-feed-video-control" aria-label={muted ? "Activer le son" : "Couper le son"} title={muted ? "Activer le son" : "Couper le son"}>
          <Icon name={muted ? "volumeOff" : "volume"} size={16}/>
        </button>
        <button type="button" onClick={openFullscreen} className="sociality-feed-video-control" aria-label="Agrandir la vidéo" title="Plein écran">
          <Icon name="expand" size={16}/>
        </button>
      </div>
    </div>
  );
}

function BrandMark() {
  return (
    <span className="sociality-header-brandmark">
      <span className="sociality-header-brandmark-icon"><img src="/sociality-mark.png" alt="" /></span>
      <span className="sociality-header-brandmark-word">SOCIALITY</span>
    </span>
  );
}

function SectionTitle({ eyebrow, title, subtitle, action }) {
  return (
    <div className="sociality-section-title mb-5 flex items-end justify-between gap-4">
      <div><p className="mb-1 text-[10px] font-extrabold uppercase tracking-[.18em] text-[#9daabc]">{eyebrow}</p><h1 className="text-[26px] font-black tracking-[-1.2px] text-[#f0f2f7] sm:text-[30px]">{title}<span className="text-[#a78bfa]">.</span></h1>{subtitle && <p className="mt-1 text-sm text-[#a1adbf]">{subtitle}</p>}</div>
      {action}
    </div>
  );
}

function formatCount(value) {
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1).replace(".", ",")} k`;
  return String(value);
}

const SOCIALITY_MEDIA_DB = "sociality-local-media-v1";
function openSocialityMediaDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB indisponible"));
    const request = indexedDB.open(SOCIALITY_MEDIA_DB, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("assets")) request.result.createObjectStore("assets"); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Ouverture du stockage média impossible"));
  });
}
async function saveSocialityMedia(file) {
  const db = await openSocialityMediaDb();
  const key = `media-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  await new Promise((resolve, reject) => {
    const transaction = db.transaction("assets", "readwrite");
    transaction.objectStore("assets").put(file, key);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Enregistrement média impossible"));
  });
  db.close();
  return key;
}
async function restoreSocialityMedia(key) {
  if (!key) return "";
  const db = await openSocialityMediaDb();
  const blob = await new Promise((resolve, reject) => {
    const request = db.transaction("assets", "readonly").objectStore("assets").get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Lecture média impossible"));
  });
  db.close();
  return blob ? URL.createObjectURL(blob) : "";
}

function cleanLocalSnapshot(value) {
  if (value === null || value === undefined) return value;
  if (typeof Blob !== "undefined" && value instanceof Blob) return undefined;
  if (Array.isArray(value)) return value.map(cleanLocalSnapshot);
  if (typeof value === "object") {
    const result = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === "file" || key === "blob") continue;
      const cleaned = cleanLocalSnapshot(entry);
      if (cleaned !== undefined) result[key] = cleaned;
    }
    return result;
  }
  if (typeof value === "string" && value.startsWith("blob:")) return "";
  return value;
}

async function restoreLocalMediaField(record, field, keyField = "mediaKey") {
  if (!record || typeof record !== "object") return record;
  if (record[keyField] && (!record[field] || (typeof record[field] === "string" && record[field].startsWith("blob:")))) {
    try { return { ...record, [field]: await restoreSocialityMedia(record[keyField]) }; }
    catch (error) { console.warn("Média local introuvable", record[keyField], error); return { ...record, [field]: "" }; }
  }
  return record;
}

async function restoreLocalMediaList(items, field = "url") {
  if (!Array.isArray(items)) return [];
  return Promise.all(items.map((item) => restoreLocalMediaField(item, field)));
}

function getHexLuminance(hex) {
  const clean = String(hex || "#ffffff").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((part) => part + part).join("") : clean;
  const number = parseInt(full.slice(0, 6), 16);
  const channels = [(number >> 16) & 255, (number >> 8) & 255, number & 255].map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return (0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]) * 255;
}

async function inspectWallpaperFile(file) {
  const objectUrl = URL.createObjectURL(file);
  let source = null;
  try {
    if (file.type.startsWith("video/")) {
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.src = objectUrl;
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = () => reject(new Error("Cette vidéo ne peut pas être lue."));
      });
      if (!Number.isFinite(video.duration) || video.duration > 20) {
        throw new Error("Choisis une vidéo courte de 20 secondes maximum.");
      }
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error("Impossible de lire l'aperçu de cette vidéo."));
      });
      if (video.duration > 0.5) {
        video.currentTime = Math.min(0.5, video.duration / 3);
        await new Promise((resolve) => { video.onseeked = resolve; setTimeout(resolve, 700); });
      }
      source = video;
    } else {
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      source = image;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 36;
    canvas.height = 36;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return "light";
    context.drawImage(source, 0, 0, 36, 36);
    const pixels = context.getImageData(0, 0, 36, 36).data;
    let total = 0;
    let count = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] < 40) continue;
      total += 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
      count += 1;
    }
    return count && total / count < 128 ? "dark" : "light";
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const SOCIALITY_FIRST_RUN_INTERESTS = ["Lifestyle", "Créativité", "Technologie", "Culture", "Sport", "Musique", "Photographie", "Voyage"];
const SOCIALITY_FIRST_RUN_STYLES = [
  { id: "explorer", title: "Explorateur", detail: "Découvrir de nouveaux sujets et créateurs.", symbol: "⌕" },
  { id: "creator", title: "Créateur", detail: "Publier, partager et développer tes idées.", symbol: "✦" },
  { id: "community", title: "Communauté", detail: "Suivre tes proches et participer aux échanges.", symbol: "◎" },
  { id: "observer", title: "Observateur", detail: "Prendre le temps de regarder et enregistrer.", symbol: "◉" },
];

function SocialityFullscreenPortal({ children }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || typeof document === "undefined") return undefined;
    const body = document.body;
    const html = document.documentElement;
    const previous = {
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      htmlOverflow: html.style.overflow,
    };
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    html.style.overflow = "hidden";
    return () => {
      body.style.overflow = previous.bodyOverflow;
      body.style.overscrollBehavior = previous.bodyOverscroll;
      html.style.overflow = previous.htmlOverflow;
    };
  }, [mounted]);

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

function SocialityWelcomeIntro({ onContinue, onSkip }) {
  const [scene, setScene] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundSupported, setSoundSupported] = useState(false);
  const timersRef = useRef([]);
  const finishedRef = useRef(false);
  const onContinueRef = useRef(onContinue);
  const onSkipRef = useRef(onSkip);
  const reducedMotionRef = useRef(false);
  const soundEnabledRef = useRef(false);
  const audioContextRef = useRef(null);

  useEffect(() => { onContinueRef.current = onContinue; }, [onContinue]);
  useEffect(() => { onSkipRef.current = onSkip; }, [onSkip]);

  const playSignature = () => {
    if (typeof window === "undefined") return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      const context = audioContextRef.current || new AudioContextClass();
      audioContextRef.current = context;
      if (context.state === "suspended") void context.resume();
      const startAt = context.currentTime + 0.035;
      [
        { frequency: 523.25, delay: 0, duration: 0.42, gain: 0.045 },
        { frequency: 659.25, delay: 0.14, duration: 0.46, gain: 0.034 },
        { frequency: 783.99, delay: 0.29, duration: 0.62, gain: 0.026 },
      ].forEach((note) => {
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        const noteStart = startAt + note.delay;
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(note.frequency, noteStart);
        envelope.gain.setValueAtTime(0.0001, noteStart);
        envelope.gain.exponentialRampToValueAtTime(note.gain, noteStart + 0.035);
        envelope.gain.exponentialRampToValueAtTime(0.0001, noteStart + note.duration);
        oscillator.connect(envelope);
        envelope.connect(context.destination);
        oscillator.start(noteStart);
        oscillator.stop(noteStart + note.duration + 0.025);
      });
    } catch (error) {
      console.warn("SOCIALITY_INTRO_AUDIO_UNAVAILABLE", error?.name || "audio");
    }
  };

  const playAccent = (frequency = 880) => {
    const context = audioContextRef.current;
    if (!soundEnabledRef.current || !context || context.state !== "running") return;
    try {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      const starts = context.currentTime + 0.02;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, starts);
      envelope.gain.setValueAtTime(0.0001, starts);
      envelope.gain.exponentialRampToValueAtTime(0.018, starts + 0.025);
      envelope.gain.exponentialRampToValueAtTime(0.0001, starts + 0.26);
      oscillator.connect(envelope);
      envelope.connect(context.destination);
      oscillator.start(starts);
      oscillator.stop(starts + 0.28);
    } catch {}
  };

  const finishIntro = (skip = false) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setLeaving(true);
    const delay = reducedMotionRef.current ? 120 : 660;
    const timer = window.setTimeout(() => {
      if (skip) onSkipRef.current?.();
      else onContinueRef.current?.();
    }, delay);
    timersRef.current.push(timer);
  };

  useEffect(() => {
    let reduced = false;
    try {
      const audioAvailable = Boolean(window.AudioContext || window.webkitAudioContext);
      setSoundSupported(audioAvailable);
      reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
      const savedSound = audioAvailable && window.localStorage.getItem("sociality:welcome:sound:v1") === "1";
      setSoundEnabled(savedSound);
      soundEnabledRef.current = savedSound;
    } catch {}
    reducedMotionRef.current = reduced;
    const schedule = (callback, delay) => {
      const timer = window.setTimeout(callback, delay);
      timersRef.current.push(timer);
    };
    if (reduced) {
      schedule(() => setScene(2), 220);
      schedule(() => finishIntro(false), 1050);
    } else {
      schedule(() => { setScene(1); playAccent(784); }, 1450);
      schedule(() => { setScene(2); playAccent(988); }, 3550);
      schedule(() => { playAccent(1174); finishIntro(false); }, 5650);
    }
    return () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current = [];
      try { audioContextRef.current?.close?.(); } catch {}
      audioContextRef.current = null;
    };
    // The introduction is a one-shot sequence; callback refs keep the latest parent handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSound = () => {
    if (!soundSupported) return;
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEnabledRef.current = next;
    try { window.localStorage.setItem("sociality:welcome:sound:v1", next ? "1" : "0"); } catch {}
    if (next) playSignature();
  };

  const sceneCopy = scene === 0
    ? "F&T INDUSTRY PRÉSENTE"
    : scene === 1
      ? "DÉCOUVRIR · CRÉER · SE CONNECTER"
      : "VOTRE MONDE. VOS CONNEXIONS. VOTRE UNIVERS.";

  return (
    <section className="sociality-intro-screen sociality-cinematic-intro" role="dialog" aria-modal="true" aria-labelledby="sociality-intro-title" data-scene={scene} data-exiting={leaving ? "true" : "false"}>
      <div className="sociality-cinema-ambient" aria-hidden="true"><i/><i/><i/></div>
      <div className="sociality-cinema-grain" aria-hidden="true"/>
      <div className="sociality-cinema-stage">
        <div className="sociality-cinema-orbit sociality-cinema-orbit-a" aria-hidden="true"/><div className="sociality-cinema-orbit sociality-cinema-orbit-b" aria-hidden="true"/>
        <svg className="sociality-cinema-network" viewBox="0 0 900 520" fill="none" aria-hidden="true">
          <path d="M92 270 220 170 355 236 482 104 620 188 798 92M102 375 250 326 355 236 500 392 660 300 798 92" stroke="url(#sociality-network-stroke)" strokeWidth="1.25"/>
          <path d="M220 170 250 326M482 104 500 392M620 188 660 300" stroke="url(#sociality-network-stroke)" strokeWidth="1" strokeDasharray="3 10"/>
          {[ [92,270],[220,170],[355,236],[482,104],[620,188],[798,92],[102,375],[250,326],[500,392],[660,300] ].map(([cx,cy], index) => <circle key={index} cx={cx} cy={cy} r={index===2?5:3} fill="#d9d0ff"/>)}
          <defs><linearGradient id="sociality-network-stroke" x1="92" y1="92" x2="798" y2="392" gradientUnits="userSpaceOnUse"><stop stopColor="#8c78df" stopOpacity="0"/><stop offset=".5" stopColor="#c4b5fd" stopOpacity=".8"/><stop offset="1" stopColor="#8ddcf1" stopOpacity="0"/></linearGradient></defs>
        </svg>
        <div className="sociality-cinema-mark" aria-hidden="true"><svg viewBox="0 0 72 58" fill="none"><path d="M7 15 21 27 35 7 50 27 65 15 59 47H13L7 15Z" fill="currentColor"/><path d="M14 53H58" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/></svg></div>
        <p className="sociality-cinema-kicker">{sceneCopy}</p>
        <h1 id="sociality-intro-title" className="sociality-cinema-wordmark">SOCIALITY</h1>
        <p className="sociality-cinema-tagline"><span>MORE THAN SOCIAL.</span><strong>IT'S YOUR WORLD.</strong></p>
        <div className="sociality-cinema-lightline" aria-hidden="true"/>
      </div>
      <div className="sociality-cinema-controls">
        <button type="button" className="sociality-cinema-sound" onClick={toggleSound} disabled={!soundSupported} aria-pressed={soundEnabled} aria-label={soundSupported ? (soundEnabled ? "Désactiver le son de l'introduction" : "Activer le son de l'introduction") : "Son non disponible sur cet appareil"}>
          <span aria-hidden="true">{soundEnabled ? "♫" : "◖"}</span>{!soundSupported ? "SON INDISPONIBLE" : soundEnabled ? "SON ACTIVÉ" : "ACTIVER LE SON"}
        </button>
        <div className="sociality-cinema-progress" aria-hidden="true"><span/></div>
        <button type="button" className="sociality-cinema-skip" onClick={() => finishIntro(true)}>PASSER <span aria-hidden="true">↗</span></button>
      </div>
    </section>
  );
}

function SocialityAlgoFirstRun({ onComplete, onPresentationComplete, initialStep = 0, replayOnly = false }) {
  const [step, setStep] = useState(initialStep);
  const [interests, setInterests] = useState([]);
  const [usageStyle, setUsageStyle] = useState("explorer");
  const [accountType, setAccountType] = useState("personal");
  const [privateAccount, setPrivateAccount] = useState(false);
  const [saving, setSaving] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [visibleBody, setVisibleBody] = useState("");
  useEffect(() => {
    setSpeechSupported(typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window);
    return () => { try { window.speechSynthesis?.cancel(); } catch {} };
  }, []);
  useEffect(() => {
    setSpeaking(false);
    try { window.speechSynthesis?.cancel(); } catch {}
  }, [step]);
  const presenterSteps = [
    {
      eyebrow: "BIENVENUE DANS TON UNIVERS",
      title: "Bonjour. Je suis ALGO.",
      body: "Je suis l'assistant de SOCIALITY. Je suis là pour t'accueillir, t'aider à prendre tes repères et te faire découvrir ton univers.",
      speech: "Bonjour et bienvenue sur Sociality. Je suis ALGO, votre assistant. Je suis là pour vous accueillir, vous aider à prendre vos repères et découvrir votre univers.",
      expression: "welcome",
    },
    {
      eyebrow: "DÉCOUVRIR · PARTAGER · ÉCHANGER",
      title: "Tout commence par une connexion.",
      body: "Explore les profils, découvre les Réels et les recommandations, puis partage photos, vidéos et Stories. Suis les créateurs qui t'inspirent et échange avec ta communauté.",
      speech: "Ici, vous pouvez explorer les profils, découvrir les Réels et les recommandations, puis partager des photos, des vidéos et des Stories. Suivez les créateurs qui vous inspirent et échangez avec votre communauté.",
      expression: "curious",
    },
    {
      eyebrow: "TON UNIVERS, TES RÈGLES",
      title: "À toi de lui donner vie.",
      body: "Personnalise ton profil, organise tes contenus et garde la main sur ta confidentialité et tes notifications. SOCIALITY s'adapte à ton univers ; je reste là pour t'aider.",
      speech: "Personnalisez votre profil, organisez vos contenus et gardez le contrôle de votre confidentialité et de vos notifications. Sociality s'adapte à votre univers. Je reste là pour vous aider.",
      expression: "excited",
    },
  ];
  const isReplayEnd = replayOnly && step >= presenterSteps.length;
  const isSetup = !replayOnly && step >= presenterSteps.length;
  const current = presenterSteps[Math.min(step, presenterSteps.length - 1)];
  useEffect(() => {
    const message = isSetup || isReplayEnd ? "" : current.body;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced || isSetup) { setVisibleBody(message); return undefined; }
    setVisibleBody("");
    let position = 0;
    const timer = window.setInterval(() => {
      position = Math.min(message.length, position + 2);
      setVisibleBody(message.slice(0, position));
      if (position >= message.length) window.clearInterval(timer);
    }, 15);
    return () => window.clearInterval(timer);
  }, [step, current.body, isSetup, isReplayEnd]);
  const toggleInterest = (interest) => setInterests((currentValues) => currentValues.includes(interest) ? currentValues.filter((value) => value !== interest) : [...currentValues, interest]);
  const stopSpeaking = () => {
    try { window.speechSynthesis?.cancel(); } catch {}
    setSpeaking(false);
  };
  const speakCurrentStep = () => {
    if (!speechSupported || typeof window === "undefined" || isSetup) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(current.speech || `${current.title}. ${current.body}`);
      utterance.lang = "fr-FR";
      utterance.rate = 0.94;
      utterance.pitch = 1.02;
      const frenchVoice = window.speechSynthesis.getVoices().find((voice) => /^fr(-|_)/i.test(voice.lang));
      if (frenchVoice) utterance.voice = frenchVoice;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } catch { setSpeaking(false); }
  };
  const finish = async () => {
    if (saving) return;
    setSaving(true);
    stopSpeaking();
    try { await onComplete({ interests, usageStyle, accountType, isPrivate: privateAccount }); }
    finally { setSaving(false); }
  };
  const accountTypes = [
    { id: "personal", title: "Personnel", detail: "Partager ton quotidien et tes passions.", symbol: "✦" },
    { id: "professional", title: "Professionnel", detail: "Présenter ton activité ou ton entreprise.", symbol: "◈" },
    { id: "creator", title: "Créateur", detail: "Développer ton audience et tes contenus.", symbol: "✧" },
  ];

  return (
    <section className="sociality-algo-first-run sociality-algo-presenter" role="dialog" aria-modal="true" aria-labelledby="sociality-guide-title" data-guide-step={step} data-guide-mode={isSetup ? "setup" : "presenter"}>
      <div className="sociality-guide-orbit sociality-guide-orbit-a" aria-hidden="true"/><div className="sociality-guide-orbit sociality-guide-orbit-b" aria-hidden="true"/>
      <div className="sociality-guide-panel">
        <header className="sociality-guide-header"><div className="sociality-guide-brand"><span className="sociality-guide-mini-crown">♛</span><span><b>SOCIALITY</b><small>{isSetup ? "PERSONNALISE TON UNIVERS" : "PRÉSENTÉ PAR ALGO"}</small></span></div><span className="sociality-guide-counter">{isSetup ? "À TON IMAGE" : `${step + 1} / ${presenterSteps.length}`}</span></header>
        <div className="sociality-guide-progress" aria-label={isSetup ? "Personnalisation" : `Présentation ${step + 1} sur ${presenterSteps.length}`}><span style={{ width: `${isSetup ? 100 : ((step + 1) / presenterSteps.length) * 100}%` }}/></div>
        {!isSetup && !isReplayEnd ? (
          <div className="sociality-presenter-stage" key={`presenter-${step}`}>
            <div className={`sociality-guide-character sociality-presenter-character${speaking ? " is-speaking" : ""}`}><div className="sociality-guide-aura"/><div className="sociality-presenter-led-ring" aria-hidden="true"/><AlgoFace expression={speaking ? "speaking" : current.expression} color="#b9a5ff" enabled motion="expressive" tone="dark" className="sociality-guide-face sociality-presenter-face"/><span className="sociality-guide-character-label">ALGO <i>•</i> TON PRÉSENTATEUR</span></div>
            <div className="sociality-guide-message sociality-presenter-message"><p className="sociality-guide-eyebrow">{current.eyebrow}</p><h2 id="sociality-guide-title">{current.title}</h2><p className="sociality-guide-body" aria-label={current.body}>{visibleBody}<span className="sociality-presenter-caret" aria-hidden="true">▍</span></p><button type="button" className="sociality-guide-listen sociality-presenter-listen" disabled={!speechSupported} onClick={speaking ? stopSpeaking : speakCurrentStep} aria-label={speaking ? "Arrêter ALGO" : "Écouter ALGO"}>{speechSupported ? (speaking ? "Ⅱ  Arrêter ALGO" : "▶  Écouter ALGO") : "Voix non disponible sur cet appareil"}</button></div>
            <div className="sociality-presenter-caption" aria-hidden="true"><span/><span/><span/></div>
          </div>
        ) : isReplayEnd ? (
          <div className="sociality-presenter-replay-end">
            <div className="sociality-presenter-replay-character"><div className="sociality-guide-aura"/><div className="sociality-presenter-led-ring" aria-hidden="true"/><AlgoFace expression="happy" color="#b9a5ff" enabled motion="expressive" tone="dark" className="sociality-guide-face sociality-presenter-face"/></div>
            <p className="sociality-guide-eyebrow">PRÉSENTATION TERMINÉE</p>
            <h2 id="sociality-guide-title">Bienvenue dans ton univers.</h2>
            <p className="sociality-guide-body">Tu peux maintenant retrouver ton fil, découvrir des profils, partager tes idées et échanger avec ta communauté. ALGO reste accessible depuis SOCIALITY.</p>
          </div>
        ) : (
          <div className="sociality-guide-main sociality-presenter-setup-main">
            <div className="sociality-presenter-setup-intro"><div className="sociality-guide-character sociality-presenter-setup-character"><div className="sociality-guide-aura"/><div className="sociality-presenter-led-ring" aria-hidden="true"/><AlgoFace expression="happy" color="#b9a5ff" enabled motion="normal" tone="dark" className="sociality-guide-face sociality-presenter-face"/></div><div><p className="sociality-guide-eyebrow">DERNIÈRE ÉTAPE</p><h2 id="sociality-guide-title">Faisons de cet univers le tien.</h2><p className="sociality-guide-body">Quelques préférences pour adapter ton expérience. Tu pourras tout modifier plus tard.</p></div></div>
            <div className="sociality-presenter-preferences">
              <section className="sociality-presenter-preference-card"><div className="sociality-presenter-section-heading"><b>Tes centres d'intérêt</b><small>Facultatif · plusieurs choix possibles</small></div><div className="sociality-guide-choices sociality-guide-interest-choices">{SOCIALITY_FIRST_RUN_INTERESTS.map((interest) => <button type="button" key={interest} aria-pressed={interests.includes(interest)} className={interests.includes(interest) ? "is-selected" : ""} onClick={() => toggleInterest(interest)}><span>{interests.includes(interest) ? "✓" : "+"}</span>{interest}</button>)}</div></section>
              <section className="sociality-presenter-preference-card"><div className="sociality-presenter-section-heading"><b>Ton rythme sur SOCIALITY</b><small>Un point de départ, jamais une limite</small></div><div className="sociality-presenter-style-grid">{SOCIALITY_FIRST_RUN_STYLES.map((style) => <button type="button" key={style.id} aria-pressed={usageStyle === style.id} className={usageStyle === style.id ? "is-selected" : ""} onClick={() => setUsageStyle(style.id)}><span className="sociality-guide-style-symbol">{style.symbol}</span><span><b>{style.title}</b><small>{style.detail}</small></span><i>{usageStyle === style.id ? "✓" : ""}</i></button>)}</div></section>
              <section className="sociality-presenter-preference-card"><div className="sociality-presenter-section-heading"><b>Ton type de compte</b><small>Indépendant de la confidentialité</small></div><div className="sociality-presenter-account-grid">{accountTypes.map((item) => <button type="button" key={item.id} aria-pressed={accountType === item.id} className={accountType === item.id ? "is-selected" : ""} onClick={() => setAccountType(item.id)}><span>{item.symbol}</span><b>{item.title}</b><small>{item.detail}</small></button>)}</div></section>
              <section className="sociality-presenter-preference-card"><div className="sociality-presenter-section-heading"><b>Qui peut voir ton profil ?</b><small>Tu pourras changer ce choix à tout moment</small></div><div className="sociality-presenter-privacy-grid"><button type="button" aria-pressed={!privateAccount} className={!privateAccount ? "is-selected" : ""} onClick={() => setPrivateAccount(false)}><span>◎</span><b>Public</b><small>Ton profil et tes contenus publics peuvent être découverts.</small></button><button type="button" aria-pressed={privateAccount} className={privateAccount ? "is-selected" : ""} onClick={() => setPrivateAccount(true)}><span>▣</span><b>Privé</b><small>Tu acceptes les demandes avant de partager tes publications.</small></button></div></section>
              <p className="sociality-presenter-setup-note">Tu peux ignorer les centres d'intérêt et commencer avec des recommandations générales.</p>
            </div>
          </div>
        )}
        <footer className="sociality-guide-footer sociality-presenter-footer">
          {isReplayEnd ? <button type="button" className="sociality-guide-back" onClick={() => onPresentationComplete?.()}>Fermer</button> : isSetup ? <button type="button" className="sociality-guide-back" disabled={saving} onClick={() => setStep(presenterSteps.length - 1)}>Retour</button> : <button type="button" className="sociality-guide-back" onClick={() => { stopSpeaking(); setStep(presenterSteps.length); }}>Passer</button>}
          {isReplayEnd ? <button type="button" className="sociality-guide-next" onClick={() => onPresentationComplete?.()}>Entrer dans SOCIALITY<span aria-hidden="true">→</span></button> : !isSetup ? <button type="button" className="sociality-guide-next" onClick={() => { stopSpeaking(); setStep((value) => Math.min(presenterSteps.length, value + 1)); }}>{step === presenterSteps.length - 1 ? (replayOnly ? "Terminer la présentation" : "Personnaliser mon espace") : "Continuer"}<span aria-hidden="true">→</span></button> : <button type="button" className="sociality-guide-next" disabled={saving} onClick={() => void finish()}>{saving ? "Enregistrement…" : "Entrer dans SOCIALITY"}<span aria-hidden="true">→</span></button>}
        </footer>
        <p className="sociality-guide-privacy sociality-presenter-privacy">Présentation facultative · Tu peux revoir cet accueil dans les paramètres.</p>
      </div>
    </section>
  );
}

function AlgoFace({ expression = "idle", color = "#a78bfa", enabled = true, motion = "normal", tone = "dark", className = "" }) {
  const safeExpression = ["idle", "neutral", "morning", "evening", "sleep", "happy", "writing", "thinking", "speaking", "satisfied", "confused", "surprise", "curious", "excited", "astonished", "proud", "welcome", "sad"].includes(expression) ? expression : "idle";
  const faceColor = enabled ? color : "#b8b8c2";
  return (
    <span className={`algo-face algo-face--${safeExpression} ${className}`} data-motion={motion} data-tone={tone} style={{ "--algo-face-color": faceColor }} aria-hidden="true">
      <span className="algo-face-shine"/>
      <span className="algo-face-brows"><i/><i/></span>
      <span className="algo-face-eyes">
        <i className="algo-face-eye"><b/></i>
        <i className="algo-face-eye"><b/></i>
      </span>
      <span className="algo-face-cheeks"><i/><i/></span>
      <span className="algo-face-mouth"/>
      <span className="algo-face-sparkle">✦</span>
    </span>
  );
}

/* ALGO V18 — local response-pattern composer.
   10 intent families × 10 openers × 10 core phrasings × 10 helpful details × 5 closings
   = 50,000 potential French response combinations. These are local rule-based patterns,
   not 50,000 manually authored facts and not a remote generative AI model. */
const ALGO_PATTERN_BANK = {
  openers: [
    "Bien sûr", "Avec plaisir", "D'accord", "Je vois", "Très bien", "On regarde ça ensemble", "Pas de souci", "Bonne question", "Allons-y", "Je suis prêt à t'aider"
  ],
  closings: [
    "Tu peux revenir vers moi pour la suite.",
    "On peut continuer tranquillement, une étape après l'autre.",
    "Commence par le point le plus important et on part de là.",
    "On adapte la suite à ton objectif et à ton rythme.",
    "Tu peux me donner ton prochain objectif."
  ],
  families: {
    greeting: {
      match: /^(salut|slt|bonjour|bonsoir|coucou|yo|hey|hello|bjr|bon matin)(\b|[!,. ]|$)/,
      cores: ["Content de te retrouver ici.", "Je suis disponible pour discuter et t'aider.", "On peut commencer par ce qui te passe par la tête.", "Bienvenue dans ton espace SOCIALITY.", "Je suis prêt à explorer une idée avec toi.", "Tu peux me parler simplement, sans formule particulière.", "On reprend quand tu veux, à ton rythme.", "Je suis là pour tes questions et tes projets.", "On peut parler de cours, de création ou de SOCIALITY.", "Une nouvelle discussion, c'est un bon point de départ."],
      details: ["Je peux aussi t'aider à organiser une tâche ou clarifier une idée.", "Tu peux écrire une phrase courte ou détailler ton besoin.", "Je connais les commandes locales de SOCIALITY et leurs limites.", "On peut aborder un sujet pratique ou juste échanger quelques messages.", "Je peux t'aider à transformer une idée en petites étapes.", "Les réponses restent simples et adaptées à ta question.", "Tu peux me demander une explication avec un exemple.", "Tu peux aussi me demander de retrouver une fonction de l'application.", "Pas besoin de tout préparer avant de commencer.", "Une seule question suffit pour lancer la discussion."]
    },
    thanks: {
      match: /(merci|thanks|je te remercie|c'est gentil|super merci|parfait merci)/,
      cores: ["Avec plaisir, c'est exactement le genre de coup de main que je peux apporter.", "Ravi que cette réponse t'ait été utile.", "Pas de quoi : l'essentiel est que tu aies une piste claire.", "Merci à toi d'avoir précisé ta demande.", "Content que l'on ait pu faire avancer le sujet.", "Tu peux revenir sur cette étape dès que nécessaire.", "C'est un plaisir de rendre les choses plus simples.", "Parfait, on garde cette avancée comme point de départ.", "Tu as maintenant une base pour continuer.", "Bien joué d'avoir pris le temps de vérifier."] ,
      details: ["Garde la méthode, elle pourra resservir sur un autre exercice.", "Une petite vérification évite souvent les erreurs.", "Tu peux avancer sans chercher à tout faire d'un coup.", "La prochaine étape peut rester très simple.", "Je peux expliquer le raisonnement autrement si besoin.", "Le plus important est de comprendre ce que tu fais.", "Tu peux conserver cette solution comme repère.", "N'hésite pas à préciser ce qui reste flou.", "On peut aussi passer à la suite de ton projet.", "Cette avancée compte, même si elle paraît petite."]
    },
    help: {
      match: /(aide[- ]?moi|j'ai besoin d'aide|besoin d'aide|peux-tu m'aider|tu peux m'aider|je suis bloqu|je ne comprends pas|je comprends pas|comment faire|comment je fais)/,
      cores: ["On va découper ton problème en petites étapes faciles à vérifier.", "Commence par me dire ce que tu essaies d'obtenir.", "Le plus utile est d'identifier précisément l'étape qui bloque.", "On peut partir de ce que tu as déjà essayé.", "Je peux t'expliquer le principe, puis te guider avec un exemple.", "Une consigne ou une capture peut m'aider à comprendre le contexte.", "On va chercher une solution claire sans compliquer inutilement.", "Tu n'as pas besoin de tout résoudre en une seule fois.", "Je peux proposer une méthode, puis vérifier ton résultat.", "On peut faire un diagnostic avant de modifier quoi que ce soit."],
      details: ["Envoie l'énoncé, le message d'erreur ou décris le résultat attendu.", "Dis-moi ce qui fonctionne déjà et à quel moment ça bloque.", "Je distinguerai les faits vérifiés des hypothèses.", "Si c'est un projet, on préservera d'abord ce qui fonctionne.", "Si c'est un cours, on verra la règle avant l'application.", "Si c'est une question pratique, donne seulement le contexte utile.", "On peut tester une étape à la fois pour repérer la cause.", "Je peux reformuler les consignes avec des mots plus simples.", "Je vais éviter de présenter une fonction non testée comme opérationnelle.", "Un exemple concret permet souvent de trouver plus vite la bonne méthode."]
    },
    study: {
      match: /(devoir|révision|revision|école|ecole|cours|exercice|maths?|français|francais|anglais|svt|histoire|géographie|geographie|contrôle|controle|ds\b)/,
      cores: ["Pour apprendre efficacement, commence par comprendre la règle avant de mémoriser.", "On peut transformer ton cours en étapes courtes : notion, exemple, entraînement.", "Le meilleur point de départ est une question précise sur la notion.", "Je peux te faire réviser progressivement avec des exercices adaptés.", "Essaie d'abord une réponse seul, puis on corrige le raisonnement.", "Une fiche courte avec les définitions et un exemple peut aider.", "On peut travailler une notion à la fois pour éviter de mélanger les méthodes.", "Je peux t'expliquer le vocabulaire puis te proposer une application.", "Pour un devoir, vérifie toujours la consigne et justifie les étapes demandées.", "Une petite série d'exercices corrigés aide à repérer ce qui est acquis."],
      details: ["Envoie la consigne exacte et je t'expliquerai la méthode pas à pas.", "Je peux créer un mini-quiz, mais je ne prétendrai pas qu'il vient de ton professeur.", "Essaie de justifier chaque réponse avec une règle ou un indice du cours.", "On peut commencer par un exemple facile puis augmenter progressivement.", "Après ta tentative, je peux relever précisément ce qui est juste ou à revoir.", "Garde quelques minutes pour relire les signes, unités et accords.", "Une pause courte entre deux notions peut aider à rester concentré.", "Je peux aussi te donner des moyens mnémotechniques simples.", "Si la notion n'a pas encore été vue en classe, dis-le et on reste sur le programme connu.", "On visera la compréhension, pas seulement la réponse finale."]
    },
    coding: {
      match: /(code|codage|programmat|javascript|typescript|react|next\.js|nextjs|html|css|python|node|npm|powershell|github|vercel|bug|erreur|terminal|site web|application)/,
      cores: ["Pour déboguer proprement, il faut d'abord reproduire le problème.", "On peut isoler la partie concernée sans refaire toute l'application.", "Commence par vérifier le message d'erreur exact et le fichier indiqué.", "La méthode la plus fiable est de modifier une chose à la fois.", "Je peux expliquer le rôle du composant avant de proposer une modification.", "Un petit test ciblé permet souvent d'éviter une régression.", "On doit préserver les gestionnaires et les données déjà opérationnels.", "Une structure simple et des noms cohérents facilitent la maintenance.", "Le terminal donne souvent plus d'informations que l'écran d'accueil.", "On peut séparer le problème d'interface du problème serveur."],
      details: ["Partage le code concerné et l'erreur complète, sans mots de passe ni clés privées.", "Avant un patch, fais une copie de la version qui fonctionne.", "Vérifie ensuite la syntaxe, puis le build et enfin le comportement dans le navigateur.", "Ne confonds pas un prototype local avec une synchronisation serveur.", "Pour Next.js, le fichier et le contexte client/serveur sont importants.", "Pour Git, contrôle le dossier courant et le statut avant de valider.", "Si une dépendance manque, il faut vérifier le package.json du vrai projet.", "Une modification minimale est plus facile à tester et à annuler.", "Je signalerai les parties que je n'ai pas pu exécuter.", "Évite de publier des identifiants ou secrets dans le code partagé."]
    },
    writing: {
      match: /(rédige|redige|écris|ecris|corrige|reformule|message|mail|email|lettre|caption|légende|legende|texte|présentation|presentation|discours)/,
      cores: ["Un bon texte commence par une intention claire et un destinataire bien identifié.", "Je peux t'aider à rendre le message plus fluide et naturel.", "Le plus efficace est d'annoncer l'idée principale dès le début.", "On peut garder ton style tout en clarifiant la formulation.", "Une phrase courte est souvent plus facile à comprendre.", "Je peux adapter le ton : simple, poli, professionnel ou enthousiaste.", "Une structure en introduction, idée principale et conclusion aide à garder le fil.", "Je peux corriger les accords et la ponctuation sans changer le sens.", "On peut rendre le texte plus convaincant avec des arguments concrets.", "Le vocabulaire doit rester adapté à la personne qui va lire le message."],
      details: ["Indique le destinataire, le but et le ton souhaité.", "Je peux préserver les informations importantes et retirer les répétitions.", "Évite d'ajouter des détails personnels qui ne sont pas nécessaires.", "Une relecture finale permet de vérifier le sens et les noms propres.", "Si c'est un devoir, garde les idées que tu peux expliquer toi-même.", "Si c'est un message à envoyer, je peux fournir une version prête à copier.", "Une bonne accroche doit rester fidèle au contenu réel.", "On peut raccourcir les phrases sans rendre le texte froid.", "La clarté compte davantage que les mots compliqués.", "Tu peux coller ton brouillon même s'il n'est pas terminé."]
    },
    planning: {
      match: /(organise|organisation|planning|planifie|programme|emploi du temps|routine|priorité|priorite|objectif|to do|liste de tâches|liste de taches)/,
      cores: ["Commence par noter les tâches, puis classe-les selon leur importance.", "Un planning réaliste prévoit aussi du temps pour les imprévus.", "Découpe ton objectif en actions suffisamment petites pour être commencées.", "Fais d'abord ce qui a une échéance proche ou débloque le reste.", "Une liste courte est souvent plus utile qu'un programme trop chargé.", "Prévois un moment de vérification à la fin de chaque étape.", "Alterne les tâches qui demandent beaucoup de concentration avec des pauses.", "Un objectif mesurable aide à savoir quand le travail est terminé.", "Garde une marge de flexibilité au lieu de remplir chaque minute.", "On peut organiser ta semaine à partir de tes horaires réels."],
      details: ["Donne-moi la durée disponible et les échéances connues.", "On peut prévoir une priorité principale et deux tâches secondaires.", "Évite de planifier plus que le temps dont tu disposes réellement.", "Une étape de dix minutes peut suffire pour commencer.", "Vérifie ton avancement et ajuste le programme si nécessaire.", "Garde les pauses et le sommeil dans ton organisation.", "Je peux transformer une longue liste en ordre d'exécution.", "Note ce qui dépend d'une autre personne ou d'un outil.", "Prévois une solution de repli pour les tâches importantes.", "Le planning doit t'aider, pas devenir une contrainte impossible."]
    },
    motivation: {
      match: /(décourag|decourag|fatigué|fatigue|j'abandonne|j abandonne|je n'y arrive pas|je n y arrive pas|difficile|stressé|stresse|motivation|confiance)/,
      cores: ["Tu peux avancer sans devoir tout réussir du premier coup.", "Une difficulté indique souvent ce qu'il faut retravailler, pas ce que tu vaux.", "Reviens à une petite action concrète que tu peux faire maintenant.", "Prends le temps de souffler, puis reprends avec un objectif plus simple.", "Les progrès peuvent être graduels et rester réels.", "Compare ton résultat à ton point de départ plutôt qu'à celui des autres.", "Tu as le droit de demander une explication différente.", "Une erreur peut servir de repère pour la prochaine tentative.", "Tu n'as pas besoin de tout porter en même temps.", "Choisis une seule étape réaliste pour relancer le mouvement."],
      details: ["On peut réduire la tâche à cinq ou dix minutes pour commencer.", "Si tu es vraiment épuisé, une pause et du repos peuvent être plus utiles.", "Demande aussi l'aide d'une personne de confiance quand la situation te dépasse.", "Repère une chose que tu as déjà comprise ou terminée.", "Un plan plus léger vaut mieux qu'un programme impossible à tenir.", "Tu peux me dire quelle partie te semble la plus difficile.", "L'objectif est de progresser à ton rythme, pas de te comparer.", "Je peux t'aider à trouver une première étape concrète.", "Si la pression devient trop forte, parle-en à un adulte de confiance.", "On peut revoir la stratégie au lieu de conclure trop vite que tu ne peux pas y arriver."]
    },
    sociality: {
      match: /(sociality|f\s*&\s*t|f&t|profil|publication|story|stories|réels|reels|messagerie|message privé|abonné|abonnés|abonnements|thème|theme|mode sombre|mode clair|algo)/,
      cores: ["Dans SOCIALITY, le plus simple est de partir de la destination que tu veux ouvrir.", "Je peux t'expliquer les fonctions visibles de l'application.", "Les changements locaux ne signifient pas automatiquement que les données sont synchronisées.", "Pour modifier ton espace, passe par les paramètres correspondant à la fonction.", "Tu peux retrouver les actions sociales depuis le profil et les publications.", "La messagerie locale et une vraie messagerie multi-utilisateur sont deux niveaux différents.", "Le rendu peut être personnalisé sans modifier le fonctionnement des actions.", "Les réglages du thème et du fond d'écran doivent rester distincts.", "Je peux t'aider à vérifier une fonctionnalité sans prétendre qu'elle existe si elle n'est pas branchée.", "On peut examiner la fonction concernée avant de toucher à son code."],
      details: ["Précise si tu es sur le fil, le profil, les messages, les Réels ou les paramètres.", "Dis-moi ce que tu vois à l'écran et ce que tu voudrais obtenir.", "Pour un vrai compte partagé, il faut une authentification et un serveur.", "Pour garder des fichiers locaux, le navigateur doit conserver ses données de site.", "Une simple maquette ne suffit pas : il faut tester l'action réelle.", "Je peux te proposer un correctif limité à la partie concernée.", "Les photos enregistrées localement ne sont pas visibles automatiquement sur un autre appareil.", "Un test sur téléphone et ordinateur aide à repérer les différences d'affichage.", "On vérifiera que les boutons existants continuent à ouvrir les bonnes pages.", "Je distinguerai toujours les fonctions locales et les services connectés."]
    },
    explain: {
      match: /(explique|c'est quoi|qu'est-ce que|quest-ce que|que signifie|définition|definition|pourquoi|comment fonctionne|comment ça marche|comment ca marche)/,
      cores: ["Je peux commencer par une définition simple, puis donner un exemple.", "L'idée principale est plus facile à comprendre quand on la découpe.", "On peut distinguer le principe, son utilité et un cas concret.", "Je vais privilégier des mots simples avant les termes techniques.", "Un exemple permet de vérifier si la notion est bien comprise.", "Il faut d'abord identifier les éléments qui interviennent.", "On peut comparer cette idée à une situation du quotidien.", "Je peux reformuler autrement si la première explication ne suffit pas.", "Le raisonnement devient plus clair si l'on avance dans l'ordre.", "Je peux aussi présenter les limites de cette explication."],
      details: ["Dis-moi le niveau de détail attendu et le contexte.", "Je peux ajouter un exemple très court après la définition.", "Si c'est une notion de cours, indique la matière et le chapitre.", "On peut ensuite vérifier la compréhension avec une question rapide.", "Je signalerai les cas où la réponse dépend du contexte.", "Une définition ne remplace pas toujours la règle complète du cours.", "Je peux éviter les termes compliqués ou les définir au passage.", "On peut résumer la notion en une phrase à retenir.", "Un contre-exemple peut aider à éviter une confusion.", "Si tu as un document, colle l'extrait précis à expliquer."]
    }
  }
};

function hashAlgoPatternSeed(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildAlgoPatternReply(raw) {
  const normalized = String(raw || "").toLocaleLowerCase("fr").trim();
  const familyPriority = ["study", "coding", "writing", "planning", "sociality", "explain", "help", "motivation", "greeting", "thanks"];
  const familyEntry = familyPriority.map((name) => [name, ALGO_PATTERN_BANK.families[name]]).find(([, family]) => family.match.test(normalized));
  if (!familyEntry) return null;
  const [, family] = familyEntry;
  const salt = Date.now();
  // Independent hash salt per slot avoids correlated indexes between phrase banks.
  const choose = (items, slot) => items[hashAlgoPatternSeed(`${normalized}|${salt}|${slot}`) % items.length];
  const opener = choose(ALGO_PATTERN_BANK.openers, 0);
  const core = choose(family.cores, 1);
  const detail = choose(family.details, 2);
  const closer = choose(ALGO_PATTERN_BANK.closings, 3);
  return `${opener} ! ${core}

${detail}

${closer}`;
}

function calculateSimpleAlgoMath(raw) {
  const value = String(raw || "").toLocaleLowerCase("fr")
    .replace(/^(?:algo[, ]*)?(?:combien font|calcule|calculer|résous|resous|fais le calcul de)\s*/i, "")
    .replace(/[?=]$/, "")
    .trim();
  const match = value.match(/^(-?\d+(?:[.,]\d+)?)\s*([+\-−×x*÷/])\s*(-?\d+(?:[.,]\d+)?)$/i);
  if (!match) return null;
  const left = Number(match[1].replace(",", "."));
  const right = Number(match[3].replace(",", "."));
  const operator = match[2];
  let result;
  if (operator === "+") result = left + right;
  else if (["-", "−"].includes(operator)) result = left - right;
  else if (["×", "x", "*"].includes(operator)) result = left * right;
  else if (["÷", "/"].includes(operator)) {
    if (right === 0) return "La division par zéro n'est pas définie. Choisis un autre diviseur.";
    result = left / right;
  }
  if (!Number.isFinite(result)) return null;
  const formatted = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 6 }).format(result);
  return `${left} ${operator} ${right} = ${formatted}.

Tu peux m'envoyer une autre opération ou me demander d'expliquer la méthode.`;
}

function formatPremiumPrice(priceMinor, currency = "XAF") {
  const value = Number(priceMinor);
  const code = /^[A-Z]{3}$/.test(String(currency || "")) ? String(currency) : "XAF";
  if (!Number.isFinite(value) || value < 0) return "Tarif non défini";
  try {
    const formatter = new Intl.NumberFormat("fr-FR", { style: "currency", currency: code });
    const fractionDigits = formatter.resolvedOptions().maximumFractionDigits;
    return formatter.format(value / (10 ** fractionDigits));
  } catch {
    return `${value.toLocaleString("fr-FR")} ${code}`;
  }
}

function formatSubscriptionDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(date);
}

function premiumDurationLabel(days) {
  const value = Number(days);
  return ({14:"2 semaines",30:"1 mois",180:"6 mois",365:"1 an"})[value] || (Number.isFinite(value) && value > 0 ? `${value} jours` : "Formule");
}

export default function Home() {
  const [page, setPage] = useState("Accueil");
  const [universeMenuOpen, setUniverseMenuOpen] = useState(false);
  const [premiumServerData, setPremiumServerData] = useState(null);
  const [premiumServerError, setPremiumServerError] = useState("");
  const [premiumServerErrorCode, setPremiumServerErrorCode] = useState("");
  const [premiumServerLoading, setPremiumServerLoading] = useState(false);
  const [adCampaigns, setAdCampaigns] = useState([]);
  const [adCampaignLoading, setAdCampaignLoading] = useState(false);
  const [adCampaignError, setAdCampaignError] = useState("");
  const [adCampaignSaving, setAdCampaignSaving] = useState(false);
  const [adCampaignDraft, setAdCampaignDraft] = useState({ name: "", objective: "visibility", budgetMinor: 0, currency: "XAF" });
  const [algoButtonPosition, setAlgoButtonPosition] = useState(null);
  const algoButtonRef = useRef(null);
  const algoDragRef = useRef({ active: false, pointerId: null, offsetX: 0, offsetY: 0 });
  const [feedTab, setFeedTab] = useState("Pour toi");
  const [feedMode, setFeedMode] = useState("Pour toi");
  const [recommendationIntensity, setRecommendationIntensity] = useState(55);
  const [recommendationFrequency, setRecommendationFrequency] = useState("standard");
  const [sponsoredPreferences, setSponsoredPreferences] = useState({ show: true, frequency: "modérée" });
  const [interestProfiles, setInterestProfiles] = useState([{ id: "personal", name: "Personnel", scores: { Lifestyle: 1, Créativité: 2, Technologie: 1, Gaming: 1, Sport: 1, Musique: 1, Voyage: 1 } }]);
  const [activeInterestProfile, setActiveInterestProfile] = useState("personal");
  const [category, setCategory] = useState("Tout");
  const [posts, setPosts] = useState(initialPosts);
  const [postsNextCursor, setPostsNextCursor] = useState(null);
  const [postsLoadingMore, setPostsLoadingMore] = useState(false);
  const postsLoadingMoreRef = useRef(false);
  const [stories, setStories] = useState(initialStories);
  const [notes, setNotes] = useState(initialNotes);
  const [noteDraft, setNoteDraft] = useState("");
  const [liked, setLiked] = useState({});
  const [saved, setSaved] = useState({});
  const [following, setFollowing] = useState({});
  const [followingAccounts, setFollowingAccounts] = useState([]);
  const [followersAccounts, setFollowersAccounts] = useState([]);
  const [pendingFollowing, setPendingFollowing] = useState({});
  const [followsLoadError, setFollowsLoadError] = useState("");
  const [comments, setComments] = useState({});
  const [commentDraft, setCommentDraft] = useState({});
  const [commentsOpen, setCommentsOpen] = useState({});
  const [commentsLoaded, setCommentsLoaded] = useState({});
  const [commentsLoading, setCommentsLoading] = useState({});
  const [interestScores, setInterestScores] = useState({ Lifestyle: 1, Créativité: 2, Technologie: 1, Gaming: 1, Sport: 1, Musique: 1, Voyage: 1 });
  const [algoInterests, setAlgoInterests] = useState([]);
  const [algoUsageStyle, setAlgoUsageStyle] = useState("explorer");
  const [algoOnboardingComplete, setAlgoOnboardingComplete] = useState(false);
  const [mutedCategories, setMutedCategories] = useState({});
  const [hiddenPosts, setHiddenPosts] = useState({});
  const [creatorAffinity, setCreatorAffinity] = useState({});
  const [openPostMenu, setOpenPostMenu] = useState(null);
  const [deletingPostIds, setDeletingPostIds] = useState({});
  const [photoEditorTarget, setPhotoEditorTarget] = useState(null);
  const [search, setSearch] = useState("");
  const headerSearchRef = useRef(null);
  const [discoverQuery, setDiscoverQuery] = useState("");
  const [discoverMode, setDiscoverMode] = useState("recommended");
  const [discoverData, setDiscoverData] = useState({ posts: [], creators: [], topics: [], generatedAt: null });
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState("");
  const [discoverRefresh, setDiscoverRefresh] = useState(0);
  const [discoverNextCursor, setDiscoverNextCursor] = useState(null);
  const [discoverHasMore, setDiscoverHasMore] = useState(false);
  const [discoverLoadingMore, setDiscoverLoadingMore] = useState(false);
  const discoverRequestRef = useRef(0);
  const [searchUsers, setSearchUsers] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftCategory, setDraftCategory] = useState("Lifestyle");
  const [draftMedia, setDraftMedia] = useState(null);
  const [draftMediaList, setDraftMediaList] = useState([]);
  const [postPublishing, setPostPublishing] = useState(false);
  const [modal, setModal] = useState("");
  const [storyText, setStoryText] = useState("");
  const [activeStory, setActiveStory] = useState(null);
  const [activeStorySequence, setActiveStorySequence] = useState([]);
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);
  const [feedLikeBurst, setFeedLikeBurst] = useState("");
  const [reelLikeBurst, setReelLikeBurst] = useState("");
  const feedLikeBurstTimerRef = useRef(null);
  const reelLikeBurstTimerRef = useRef(null);
  const [activeReel, setActiveReel] = useState(null);
  const [reelFeedTab, setReelFeedTab] = useState("Pour toi");
  const [reelCategory, setReelCategory] = useState("Tout");
  const [activeReelIndex, setActiveReelIndex] = useState(0);
  const [reelsMuted, setReelsMuted] = useState(true);
  const [reelPaused, setReelPaused] = useState(false);
  const [reelCommentDraft, setReelCommentDraft] = useState("");
  const [reelServerPosts, setReelServerPosts] = useState([]);
  const [reelsLoadStatus, setReelsLoadStatus] = useState("idle");
  const [reelsLoadError, setReelsLoadError] = useState("");
  const [reelsRetryToken, setReelsRetryToken] = useState(0);
  const [reelsNextCursor, setReelsNextCursor] = useState(null);
  const [reelsLoadingMore, setReelsLoadingMore] = useState(false);
  const reelsLoadingMoreRef = useRef(false);
  const reelsRequestVersionRef = useRef(0);
  const [betaCategory, setBetaCategory] = useState("bug");
  const [betaImpact, setBetaImpact] = useState("normal");
  const [betaMessage, setBetaMessage] = useState("");
  const [betaSubmitting, setBetaSubmitting] = useState(false);
  const [betaSubmitted, setBetaSubmitted] = useState(false);
  const [adminBetaData, setAdminBetaData] = useState(null);
  const [adminBetaLoading, setAdminBetaLoading] = useState(false);
  const [adminBetaError, setAdminBetaError] = useState("");
  const [adminBetaFilter, setAdminBetaFilter] = useState("all");
  const [adminBetaUpdating, setAdminBetaUpdating] = useState("");
  const [reelPlaybackErrors, setReelPlaybackErrors] = useState({});
  const reelVideoRefs = useRef({});
  const reelsFeedRef = useRef(null);
  const lastRecordedReel = useRef(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [showAlgoInfo, setShowAlgoInfo] = useState(false);
  const [ledColor, setLedColor] = useState("#bdbdbd");
  const [ledIntensity, setLedIntensity] = useState("medium");
  const [ledEnabled, setLedEnabled] = useState(true);
  const [wallpaperStyle, setWallpaperStyle] = useState("fond-2");
  const [wallpaperPromptSeen, setWallpaperPromptSeen] = useState(true);
  const [wallpaperMediaKey, setWallpaperMediaKey] = useState("");
  const [wallpaperServerMediaId, setWallpaperServerMediaId] = useState("");
  const [wallpaperMediaType, setWallpaperMediaType] = useState("");
  const [wallpaperScope, setWallpaperScope] = useState("global");
  const [wallpaperTargetPage, setWallpaperTargetPage] = useState("Accueil");
  const [wallpaperPreviewMode, setWallpaperPreviewMode] = useState("mobile");
  const [wallpaperAdjustments, setWallpaperAdjustments] = useState(DEFAULT_WALLPAPER_ADJUSTMENTS);
  const [wallpaperMediaUrl, setWallpaperMediaUrl] = useState("");
  const [wallpaperPattern, setWallpaperPattern] = useState("orbits");
  const [wallpaperColorA, setWallpaperColorA] = useState("#f1f1f1");
  const [wallpaperColorB, setWallpaperColorB] = useState("#c8c8c8");
  const [wallpaperTone, setWallpaperTone] = useState("dark");
  const [wallpaperDetectedTone, setWallpaperDetectedTone] = useState("dark");
  const [accentColor, setAccentColor] = useState("#8f8f8f");
  const [navGlassOpacity, setNavGlassOpacity] = useState(64);
  const [navGlassBlur, setNavGlassBlur] = useState(28);
  const [uiDensity, setUiDensity] = useState("comfortable");
  const [fontStyle, setFontStyle] = useState("system");
  const [fontFamily, setFontFamily] = useState("manrope");
  const [fontScale, setFontScale] = useState(100);
  const [buttonRadius, setButtonRadius] = useState(14);
  const [appearancePalette, setAppearancePalette] = useState(DEFAULT_APPEARANCE_PALETTE);
  const [appearancePaletteEnabled, setAppearancePaletteEnabled] = useState(false);
  const [cardRadius, setCardRadius] = useState(22);
  const [pageBackgrounds, setPageBackgrounds] = useState({});
  const [appearancePageSelection, setAppearancePageSelection] = useState("Accueil");
  const [profileAppearance, setProfileAppearance] = useState(DEFAULT_PROFILE_APPEARANCE);
  const [profilePreviewMode, setProfilePreviewMode] = useState("mobile");
  // The user's display preference is independent from the wallpaper's detected brightness.
  const [themePreference, setThemePreference] = useState("dark");
  const [systemTheme, setSystemTheme] = useState("dark");
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [adminEnabled, setAdminEnabled] = useState(false);
  const [identityAdminQuery, setIdentityAdminQuery] = useState("");
  const [identityAdminUsers, setIdentityAdminUsers] = useState([]);
  const [identityAdminPermissions, setIdentityAdminPermissions] = useState({ canManage: false, canGrantReserved: false });
  const [identityAdminSelected, setIdentityAdminSelected] = useState(null);
  const [identityAdminDraft, setIdentityAdminDraft] = useState({ accountType: "personal", subscriptionTier: "free", verificationStatus: "none", badges: [] });
  const [identityAdminLoading, setIdentityAdminLoading] = useState(false);
  const [identityAdminSaving, setIdentityAdminSaving] = useState(false);
  const [adminSection, setAdminSection] = useState("overview");
  const [adminOverview, setAdminOverview] = useState(null);
  const [adminOverviewLoading, setAdminOverviewLoading] = useState(false);
  const [adminOverviewError, setAdminOverviewError] = useState("");
  const [adminVideoData, setAdminVideoData] = useState(null);
  const [adminVideoLoading, setAdminVideoLoading] = useState(false);
  const [adminVideoError, setAdminVideoError] = useState("");
  const [adminVideoActionBusy, setAdminVideoActionBusy] = useState("");
  const [adminModerationData, setAdminModerationData] = useState(null);
  const [adminModerationLoading, setAdminModerationLoading] = useState(false);
  const [adminModerationError, setAdminModerationError] = useState("");
  const [adminModerationActionBusy, setAdminModerationActionBusy] = useState("");
  const [adminVideoSettingsDraft, setAdminVideoSettingsDraft] = useState({ enabled: true, premiumEnabled: true, maxOutputHeight: 2160, segmentSeconds: 6, maxAttempts: 3 });
  const [creatorVideoJobs, setCreatorVideoJobs] = useState([]);
  const [creatorVideoJobsLoading, setCreatorVideoJobsLoading] = useState(false);
  const [creatorVideoJobsError, setCreatorVideoJobsError] = useState("");
  const [savedThemes, setSavedThemes] = useState([]);
  const [subscriptionTier, setSubscriptionTier] = useState("Free");
  const [ftIdentity, setFtIdentity] = useState({ shareAvatar: true, shareHandle: true, shareBio: false, verified: false });
  const [ftConnections, setFtConnections] = useState({ FTHouse: false, SHOFT: false, ReveIA: false, WAVE: false, Gamity: false, Music: false, Workspace: false });
  const [wellbeingSettings, setWellbeingSettings] = useState({ hideLikeCounts: false, hideViewCounts: false, focusMode: false, onlineStatus: true, smartNotifications: true, dailyLimitMinutes: 60, breakReminders: true });
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [creatorCalendarView, setCreatorCalendarView] = useState("Agenda");
  const [showAlgoTuning, setShowAlgoTuning] = useState(false);
  const [algoFocus, setAlgoFocus] = useState(null);
  const [algoInput, setAlgoInput] = useState("");
  const [algoIsTyping, setAlgoIsTyping] = useState(false);
  const [algoPersonalization, setAlgoPersonalization] = useState(true);
  const [algoChronological, setAlgoChronological] = useState(false);
  const [algoFaceEnabled, setAlgoFaceEnabled] = useState(true);
  const [algoFaceMotion, setAlgoFaceMotion] = useState("normal");
  const [algoFaceExpression, setAlgoFaceExpression] = useState("idle");
  const [algoFacePreset, setAlgoFacePreset] = useState("auto");
  const [algoCollections, setAlgoCollections] = useState([]);
  const [lastAlgoResults, setLastAlgoResults] = useState([]);
  const [algoMessages, setAlgoMessages] = useState([
    { id: "algo-welcome", role: "assistant", text: "Salut ! Je suis ALGO, l'assistant de SOCIALITY.\n\nJe peux discuter avec toi, t'aider à comprendre la plateforme, retrouver des connaissances disponibles et organiser tes idées. Mes capacités dépendent du moteur configuré par SOCIALITY ; je te précise quand une action ou une information n'est pas disponible." }
  ]);
  const [algoPanelTab, setAlgoPanelTab] = useState("chat");
  const [algoCloudStatus, setAlgoCloudStatus] = useState("local");
  const [algoProviderStatus, setAlgoProviderStatus] = useState(null);
  const [algoThreadId, setAlgoThreadId] = useState("");
  const [algoPersonality, setAlgoPersonality] = useState("friendly");
  const [algoResponseLength, setAlgoResponseLength] = useState("balanced");
  const [algoQwenConsent, setAlgoQwenConsent] = useState(false);
  const [algoQwenSaving, setAlgoQwenSaving] = useState(false);
  const [algoPrefsReady, setAlgoPrefsReady] = useState(false);
  const [algoFeedback, setAlgoFeedback] = useState({});
  const [messagesTab, setMessagesTab] = useState("Tout");
  const [messagesLoadError, setMessagesLoadError] = useState("");
  const [messageSearch, setMessageSearch] = useState("");
  const [activeChat, setActiveChat] = useState("");
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [messageDraft, setMessageDraft] = useState("");
  const [chatMessages, setChatMessages] = useState(initialMessages);
  const [unread, setUnread] = useState({});
  const [chatContacts, setChatContacts] = useState([]);
  const [messageRequests, setMessageRequests] = useState([]);
  const [messageRequestsLoading, setMessageRequestsLoading] = useState(false);
  const [exportingPostId, setExportingPostId] = useState("");
  const [groupDraft, setGroupDraft] = useState({ name: "", description: "", participantIds: [], visibility: "Privé" });
  const [groupInfoTarget, setGroupInfoTarget] = useState(null);
  const [groupSubmitting, setGroupSubmitting] = useState(false);
  const [pinnedChats, setPinnedChats] = useState({});
  const [archivedChats, setArchivedChats] = useState({});
  const [temporaryMessages, setTemporaryMessages] = useState(false);
  const [replyingToMessage, setReplyingToMessage] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [messageAttachment, setMessageAttachment] = useState(null);
  const [callPreview, setCallPreview] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [scheduledPosts, setScheduledPosts] = useState([]);
  const [draftTags, setDraftTags] = useState("");
  const [draftMentions, setDraftMentions] = useState("");
  const [draftLocation, setDraftLocation] = useState("");
  const [draftAudience, setDraftAudience] = useState("Public");
  const [draftPollQuestion, setDraftPollQuestion] = useState("");
  const [draftPollOptions, setDraftPollOptions] = useState("Oui,Non");
  const [draftScheduleAt, setDraftScheduleAt] = useState("");
  const [editingPostId, setEditingPostId] = useState(null);
  const [postReactions, setPostReactions] = useState({});
  const [reposts, setReposts] = useState({});
  const [replyDrafts, setReplyDrafts] = useState({});
  const [storyMedia, setStoryMedia] = useState(null);
  const [storyPublishing, setStoryPublishing] = useState(false);
  const [storyAudio, setStoryAudio] = useState(null);
  const [storyResponseDraft, setStoryResponseDraft] = useState("");
  const [storyInteractiveLink, setStoryInteractiveLink] = useState("");
  const [storyInteractiveLinkLabel, setStoryInteractiveLinkLabel] = useState("Ouvrir le lien");
  const [storyInteractiveType, setStoryInteractiveType] = useState("none");
  const [storyInteractivePrompt, setStoryInteractivePrompt] = useState("");
  const [storyInteractiveOptions, setStoryInteractiveOptions] = useState(["Oui", "Non"]);
  const [storyCorrectOption, setStoryCorrectOption] = useState("option-1");
  const [storyResponseState, setStoryResponseState] = useState({});
  const [storyArchive, setStoryArchive] = useState([]);
  const [highlights, setHighlights] = useState([]);
  const [storyAudience, setStoryAudience] = useState("Abonnés");
  const [storyBackground, setStoryBackground] = useState("linear-gradient(145deg,#111827,#273a63 55%,#5d66a4)");
  const [storyTextColor, setStoryTextColor] = useState("#ffffff");
  const [storyTextFont, setStoryTextFont] = useState("bold");
  const [storyTextPosition, setStoryTextPosition] = useState("center");
  const [storyTextAlign, setStoryTextAlign] = useState("center");
  const [videoStudioMedia, setVideoStudioMedia] = useState(null);
  const [videoStudioStep, setVideoStudioStep] = useState(1);
  const [videoStudioFormat, setVideoStudioFormat] = useState("9:16");
  const [videoStudioCaption, setVideoStudioCaption] = useState("");
  const [videoStudioCategory, setVideoStudioCategory] = useState("Créativité");
  const [videoStudioAudience, setVideoStudioAudience] = useState("Public");
  const [videoStudioFilter, setVideoStudioFilter] = useState("none");
  const [videoStudioMusic, setVideoStudioMusic] = useState("Son original");
  const [videoStudioSpeed, setVideoStudioSpeed] = useState("1");
  const [videoStudioMuted, setVideoStudioMuted] = useState(false);
  const [videoStudioComments, setVideoStudioComments] = useState(true);
  const [videoStudioDuration, setVideoStudioDuration] = useState(0);
  const [videoStudioTrimStart, setVideoStudioTrimStart] = useState(0);
  const [videoStudioTrimEnd, setVideoStudioTrimEnd] = useState(0);
  const [videoStudioTitle, setVideoStudioTitle] = useState("");
  const [videoStudioTextColor, setVideoStudioTextColor] = useState("#ffffff");
  const [videoStudioAudio, setVideoStudioAudio] = useState(null);
  const [videoStudioTextStart, setVideoStudioTextStart] = useState(0);
  const [videoStudioTextEnd, setVideoStudioTextEnd] = useState(0);
  const [videoStudioKeyframes, setVideoStudioKeyframes] = useState([]);
  const [videoStudioExporting, setVideoStudioExporting] = useState(false);
  const [videoStudioExportUrl, setVideoStudioExportUrl] = useState("");
  const [videoStudioExportFile, setVideoStudioExportFile] = useState(null);
  const [videoStudioProjectName, setVideoStudioProjectName] = useState("Mon montage");
  const [savedVideoProjects, setSavedVideoProjects] = useState([]);
  const [cameraStream, setCameraStream] = useState(null);
  const [cameraFacing, setCameraFacing] = useState("user");
  const [cameraError, setCameraError] = useState("");
  const [isVideoRecording, setIsVideoRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const cameraPreviewRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const recordingStartedAtRef = useRef(0);
  const videoStudioPreviewRef = useRef(null);
  const [watchHistory, setWatchHistory] = useState([]);
  const [reelLikes, setReelLikes] = useState({});
  const [reelComments, setReelComments] = useState({});
  const [reelCommentsLoading, setReelCommentsLoading] = useState({});
  const [reelReplyTo, setReelReplyTo] = useState(null);
  const [communities, setCommunities] = useState([]);
  const [communityPosts, setCommunityPosts] = useState([]);
  const [events, setEvents] = useState([]);
  const [creatorStats, setCreatorStats] = useState(null);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [restrictedUsers, setRestrictedUsers] = useState([]);
  const [reports, setReports] = useState([]);
  const [privacySettings, setPrivacySettings] = useState({ privateAccount: false, allowMessages: true, showActivity: true, filterComments: true, allowMentions: true, twoFactorDemo: false });
  const [profilePrivacyFields, setProfilePrivacyFields] = useState({ display_name: "public", username: "public", avatar: "public", banner: "public", bio: "public", education: "private", profession: "private", location: "private", contacts: "private", links: "public", account_type: "public", stats: "public", followers_list: "public", following_list: "public", posts: "public", activity: "private" });
  const [messagingAllowFrom, setMessagingAllowFrom] = useState("everyone");
  const [serverPrivacyLoading, setServerPrivacyLoading] = useState(false);
  const [serverPrivacySaving, setServerPrivacySaving] = useState("");
  const [serverPrivacyError, setServerPrivacyError] = useState("");
  const [followRequests, setFollowRequests] = useState([]);
  const [followRequestsLoading, setFollowRequestsLoading] = useState(false);
  const [followRequestAction, setFollowRequestAction] = useState("");
  const [notificationSettings, setNotificationSettings] = useState({ likes: true, comments: true, follows: true, messages: true, groups: true });
  const [closeFriends, setCloseFriends] = useState([]);
  const [profileTabs, setProfileTabs] = useState("Publications");
  const [profileLink, setProfileLink] = useState("");
  const [profileBanner, setProfileBanner] = useState("");
  const [profileMediaUploading, setProfileMediaUploading] = useState("");
  const avatarFileInputRef = useRef(null);
  const bannerFileInputRef = useRef(null);
  const [profileBannerMediaKey, setProfileBannerMediaKey] = useState("");
  const [profileViewUser, setProfileViewUser] = useState(null);
  const [profileViewPosts, setProfileViewPosts] = useState([]);
  const [profileViewHighlights, setProfileViewHighlights] = useState([]);
  const [profileViewLoading, setProfileViewLoading] = useState(false);
  const profileViewRequestRef = useRef(0);
  const [profileListTarget, setProfileListTarget] = useState(null);
  const [profilePostDetail, setProfilePostDetail] = useState(null);
  const [contactNicknames, setContactNicknames] = useState({});
  const [activeCommunity, setActiveCommunity] = useState(null);
  const [communityDraft, setCommunityDraft] = useState({ name: "", topic: "Créativité", description: "", rules: "Respect et bienveillance." });
  const [eventDraft, setEventDraft] = useState({ title: "", date: "", place: "En ligne", community: "" });
  const [hubSearch, setHubSearch] = useState("");
  const [profile, setProfile] = useState(currentUser);
  const [profileDraft, setProfileDraft] = useState({ name: currentUser.name, handle: currentUser.handle, nickname: currentUser.nickname || "", bio: currentUser.bio, links: "", accountType: currentUser.accountType || "personal", isPrivate: currentUser.isPrivate === true });
  const [ftAccountEmail, setFtAccountEmail] = useState("");
  const [ftEmailStatus, setFtEmailStatus] = useState("not-added");
  const [ftEmailDraft, setFtEmailDraft] = useState("");
  const [passwordHelpOpen, setPasswordHelpOpen] = useState(false);
  const [themeNameDraft, setThemeNameDraft] = useState("Mon thème");
  const [algorithmNow, setAlgorithmNow] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [serverAuthStatus, setServerAuthStatus] = useState("checking");
  const [serverUserId, setServerUserId] = useState("");
  const [appearanceSyncStatus, setAppearanceSyncStatus] = useState("local");
  const [appearanceSyncTick, setAppearanceSyncTick] = useState(0);
  const [serverDataStatus, setServerDataStatus] = useState("loading");
  const [showBrandIntro, setShowBrandIntro] = useState(false);
  const [showAlgoFirstRun, setShowAlgoFirstRun] = useState(false);
  const [algoFirstRunInitialStep, setAlgoFirstRunInitialStep] = useState(0);
  const [algoFirstRunReplayOnly, setAlgoFirstRunReplayOnly] = useState(false);
  const [serverRefreshing, setServerRefreshing] = useState(false);
  const feedRefreshInFlightRef = useRef(false);
  const refreshServerFeedRef = useRef(null);
  const reelsRefreshInFlightRef = useRef(false);
  const pullToRefreshStartRef = useRef(null);
  const messageEndRef = useRef(null);
  const algoEndRef = useRef(null);
  const scheduledProcessingRef = useRef(new Set());
  const toastTimer = useRef(null);
  const appearanceSyncRef = useRef({ revision: 1, ready: false, lastSynced: "", timer: null });
  const algoPrefsSyncRef = useRef({ lastSynced: "", timer: null });
  const algoAccountRef = useRef("");

  // L'horloge est initialisée après l'hydratation pour rester compatible avec l'export Android.
  useEffect(() => {
    setAlgorithmNow(Date.now());
    const clockTimer = window.setInterval(() => setAlgorithmNow(Date.now()), 60000);
    return () => window.clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    if (!hydrated || !activeInterestProfile) return;
    setInterestProfiles(current => {
      const index = current.findIndex(item => item.id === activeInterestProfile);
      if (index < 0) return current;
      if (JSON.stringify(current[index].scores) === JSON.stringify(interestScores)) return current;
      return current.map((item, i) => i === index ? { ...item, scores: { ...interestScores } } : item);
    });
  }, [hydrated, activeInterestProfile, interestScores]);

  useEffect(() => {
    const timer=window.setInterval(()=>setSessionSeconds(value=>value+1),1000);
    return ()=>window.clearInterval(timer);
  },[]);

  useEffect(() => {
    if (!wellbeingSettings.breakReminders || wellbeingSettings.dailyLimitMinutes <= 0) return;
    const limit=wellbeingSettings.dailyLimitMinutes*60;
    if (sessionSeconds>0 && sessionSeconds%limit===0) notify("Petit rappel : prends une pause si tu en ressens le besoin.");
  },[sessionSeconds,wellbeingSettings.breakReminders,wellbeingSettings.dailyLimitMinutes]);

  const resolvedTheme = "dark"; // SOCIALITY V43 : thème sombre unique, cohérent sur toutes les pages.
  const accentContrastRatio = getContrastRatio(accentColor, resolvedTheme === "dark" ? "#15191F" : "#FFFFFF");

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.socialityTheme = resolvedTheme;
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const syncSystemTheme = () => setSystemTheme(media.matches ? "dark" : "light");
    syncSystemTheme();
    media.addEventListener?.("change", syncSystemTheme);
    return () => media.removeEventListener?.("change", syncSystemTheme);
  }, []);

  useEffect(() => {
    if (!showAlgoInfo) {
      const sleepTimer = window.setTimeout(() => setAlgoFaceExpression("sleep"), 90000);
      return () => window.clearTimeout(sleepTimer);
    }
    return undefined;
  }, [showAlgoInfo]);

  useEffect(() => {
    if (!["happy", "speaking", "satisfied", "confused", "surprise", "excited", "astonished", "proud", "welcome"].includes(algoFaceExpression)) return;
    const resetExpression = window.setTimeout(() => setAlgoFaceExpression("idle"), algoFaceExpression === "speaking" ? 1300 : 1900);
    return () => window.clearTimeout(resetExpression);
  }, [algoFaceExpression]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onKeyDown = (event) => { if (event.key === "Escape") setThemeMenuOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [themeMenuOpen]);

  useEffect(() => {
    if (!universeMenuOpen) return;
    const onKeyDown = (event) => { if (event.key === "Escape") setUniverseMenuOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [universeMenuOpen]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (window.matchMedia("(min-width: 768px)").matches && headerSearchRef.current) {
          event.preventDefault();
          setProfileMenuOpen(false);
          setNotificationsOpen(false);
          setUniverseMenuOpen(false);
          headerSearchRef.current.focus();
          setSearchFocused(true);
        }
      }
      if (event.key === "Escape") setProfileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onMove = (event) => {
      const drag = algoDragRef.current;
      if (!drag.active || (drag.pointerId !== null && event.pointerId !== drag.pointerId)) return;
      const width = algoButtonRef.current?.offsetWidth || 58;
      const height = algoButtonRef.current?.offsetHeight || 58;
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, event.clientX - drag.offsetX));
      const top = Math.max(76, Math.min(window.innerHeight - height - 86, event.clientY - drag.offsetY));
      if (Math.abs(event.clientX - (drag.startX || event.clientX)) + Math.abs(event.clientY - (drag.startY || event.clientY)) > 6) drag.moved = true;
      setAlgoButtonPosition({ left, top });
    };
    const onUp = (event) => {
      if (algoDragRef.current.pointerId !== null && event.pointerId !== algoDragRef.current.pointerId) return;
      algoDragRef.current.active = false;
      algoDragRef.current.pointerId = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onUp); };
  }, []);

  useEffect(() => {
    const restoreLocalState = async () => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY) || LEGACY_STORAGE_KEYS.map((key) => window.localStorage.getItem(key)).find(Boolean);
      if (stored) {
        const data = JSON.parse(stored);
        // Publications and stories are server-owned. Ignore legacy local/demo snapshots.
        if (Array.isArray(data.notes)) setNotes(data.notes.filter((note) => !isLegacySampleAccount(note.personId) && !/^note-(maya|noah|lina|adam|sara|ethan|ines)$/i.test(String(note.id || ""))));
        if (data.saved) setSaved(stripLegacySampleMap(data.saved));
        // Messages and conversations are loaded only from authenticated server routes.
        if (data.interestScores) setInterestScores(data.interestScores);
        if (Array.isArray(data.algoInterests)) setAlgoInterests(data.algoInterests.filter((item) => SOCIALITY_FIRST_RUN_INTERESTS.includes(item)));
        if (["explorer", "creator", "community", "observer"].includes(data.algoUsageStyle)) setAlgoUsageStyle(data.algoUsageStyle);
        if (data.algoOnboardingComplete === true) setAlgoOnboardingComplete(true);
        if (data.mutedCategories) setMutedCategories(data.mutedCategories);
        if (data.hiddenPosts) setHiddenPosts(stripLegacySampleMap(data.hiddenPosts));
        if (data.creatorAffinity) setCreatorAffinity(stripLegacySampleMap(data.creatorAffinity));
        // Account identity, avatar, role and session are server-owned. Never
        // hydrate them from a shared browser snapshot (avoids cross-account ghosts).
        if (Array.isArray(data.algoMessages) && data.algoMessages.length) setAlgoMessages(data.algoMessages);
        if (Array.isArray(data.algoCollections)) setAlgoCollections(data.algoCollections);
        // V43 : l'ancienne préférence claire/automatique reste lisible, mais l'interface active est unifiée en sombre.
        setThemePreference("dark");
        if (data.algoFaceEnabled !== undefined) setAlgoFaceEnabled(data.algoFaceEnabled !== false);
        if (algoFacePresets.some((item) => item.id === data.algoFacePreset)) setAlgoFacePreset(data.algoFacePreset);
        if (["normal", "reduced", "off"].includes(data.algoFaceMotion)) setAlgoFaceMotion(data.algoFaceMotion);
        if (data.algoPersonalization !== undefined) setAlgoPersonalization(data.algoPersonalization);
        if (data.algoChronological !== undefined) setAlgoChronological(data.algoChronological);
        if (data.ledColor) setLedColor(data.ledColor);
        if (data.ledIntensity) setLedIntensity(data.ledIntensity);
        if (data.ledEnabled !== undefined) setLedEnabled(data.ledEnabled);
        if (["crown", "city", "minimal", "night", "blue-depth", "golden-hour", "design", "custom", ...Array.from({ length: 9 }, (_, index) => `fond-${index + 1}`)].includes(data.wallpaperStyle)) setWallpaperStyle(["crown", "night"].includes(data.wallpaperStyle) ? "fond-2" : data.wallpaperStyle);
        // Retain the neutral monochrome default, but restore an explicitly saved accent.
        setAccentColor(/^#[0-9a-f]{6}$/i.test(data.accentColor || "") ? data.accentColor : "#8f8f8f");
        if (Number.isFinite(data.navGlassOpacity)) setNavGlassOpacity(Math.min(88, Math.max(38, data.navGlassOpacity)));
        if (Number.isFinite(data.navGlassBlur)) setNavGlassBlur(Math.min(40, Math.max(12, data.navGlassBlur)));
        if (["compact", "comfortable", "spacious"].includes(data.uiDensity)) setUiDensity(data.uiDensity);
        if (["system", "rounded", "editorial"].includes(data.fontStyle)) setFontStyle(data.fontStyle);
        if (Number.isFinite(data.cardRadius)) setCardRadius(Math.min(30, Math.max(14, data.cardRadius)));
        if (data.wallpaperPromptSeen !== undefined) setWallpaperPromptSeen(true);
        if (data.wallpaperPattern) setWallpaperPattern(data.wallpaperPattern);
        if (data.wallpaperColorA) setWallpaperColorA(data.wallpaperColorA);
        if (data.wallpaperColorB) setWallpaperColorB(data.wallpaperColorB);
        if (["auto", "light", "dark"].includes(data.wallpaperTone)) setWallpaperTone(data.wallpaperTone);
        if (["light", "dark"].includes(data.wallpaperDetectedTone)) setWallpaperDetectedTone(data.wallpaperDetectedTone);
        if (data.wallpaperScope === "section" || data.wallpaperScope === "global") setWallpaperScope(data.wallpaperScope);
        if (APPEARANCE_PAGE_OPTIONS.includes(data.wallpaperTargetPage)) setWallpaperTargetPage(data.wallpaperTargetPage);
        if (data.wallpaperAdjustments && typeof data.wallpaperAdjustments === "object") setWallpaperAdjustments({ ...DEFAULT_WALLPAPER_ADJUSTMENTS, ...data.wallpaperAdjustments });
        if (data.appearancePalette && typeof data.appearancePalette === "object") setAppearancePalette({ ...DEFAULT_APPEARANCE_PALETTE, ...data.appearancePalette });
        if (data.appearancePaletteEnabled !== undefined) setAppearancePaletteEnabled(data.appearancePaletteEnabled === true);
        if (["system", "manrope", "arial", "editorial", "mono"].includes(data.fontFamily)) setFontFamily(data.fontFamily);
        if (Number.isFinite(data.fontScale)) setFontScale(Math.min(115, Math.max(90, data.fontScale)));
        if (Number.isFinite(data.buttonRadius)) setButtonRadius(Math.min(24, Math.max(0, data.buttonRadius)));
        if (data.wallpaperServerMediaId) {
          setWallpaperServerMediaId(data.wallpaperServerMediaId);
          setWallpaperMediaType("image");
          setWallpaperMediaUrl(`/api/preferences/media/${encodeURIComponent(data.wallpaperServerMediaId)}`);
          setWallpaperStyle("custom");
        } else if (data.wallpaperMediaKey) {
          setWallpaperMediaKey(data.wallpaperMediaKey);
          setWallpaperMediaType(data.wallpaperMediaType || "image");
          try { setWallpaperMediaUrl(await restoreSocialityMedia(data.wallpaperMediaKey)); }
          catch (mediaError) { console.warn("Fond personnalisé indisponible", mediaError); setWallpaperStyle("fond-2"); setWallpaperMediaKey(""); setWallpaperMediaType(""); }
        }
        if (data.feedMode) setFeedMode(data.feedMode);
        if (Number.isFinite(data.recommendationIntensity)) setRecommendationIntensity(data.recommendationIntensity);
        if (data.recommendationFrequency) setRecommendationFrequency(data.recommendationFrequency);
        if (data.sponsoredPreferences) setSponsoredPreferences(data.sponsoredPreferences);
        if (Array.isArray(data.interestProfiles)) setInterestProfiles(data.interestProfiles);
        if (data.activeInterestProfile) setActiveInterestProfile(data.activeInterestProfile);
        if (Array.isArray(data.savedThemes)) setSavedThemes(data.savedThemes);
        if (data.pageBackgrounds && typeof data.pageBackgrounds === "object" && !Array.isArray(data.pageBackgrounds)) {
          const validPageBackgrounds = Object.fromEntries(Object.entries(data.pageBackgrounds).filter(([key, value]) => APPEARANCE_PAGE_OPTIONS.includes(key) && PAGE_BACKGROUND_PRESETS.some((preset) => preset.id === value)));
          setPageBackgrounds(validPageBackgrounds);
        }
        if (data.profileAppearance && typeof data.profileAppearance === "object") {
          const candidate = data.profileAppearance;
          setProfileAppearance({
            layout: ["classic", "spotlight", "minimal"].includes(candidate.layout) ? candidate.layout : "classic",
            surface: ["soft", "glass", "graphite"].includes(candidate.surface) ? candidate.surface : "soft",
            accent: /^#[0-9a-f]{6}$/i.test(candidate.accent || "") ? candidate.accent : DEFAULT_PROFILE_APPEARANCE.accent,
            showBio: candidate.showBio !== false,
            showStats: candidate.showStats !== false,
            avatarCrop: sanitizeProfileCrop(candidate.avatarCrop),
            bannerCrop: sanitizeProfileCrop(candidate.bannerCrop),
          });
        }
        if (data.ftIdentity) setFtIdentity(data.ftIdentity);
        if (data.ftConnections && typeof data.ftConnections === "object") setFtConnections((current) => ({ ...current, ...data.ftConnections }));
        if (data.ftAccountEmail) { setFtAccountEmail(data.ftAccountEmail); setFtEmailDraft(data.ftAccountEmail); }
        if (data.ftEmailStatus) setFtEmailStatus(data.ftEmailStatus);
        if (data.wellbeingSettings) setWellbeingSettings(data.wellbeingSettings);
        // Contact lists are loaded from /api/conversations after the session check.
        if (data.pinnedChats) setPinnedChats(stripLegacySampleMap(data.pinnedChats));
        if (data.archivedChats) setArchivedChats(stripLegacySampleMap(data.archivedChats));
        if (data.temporaryMessages !== undefined) setTemporaryMessages(data.temporaryMessages);
        if (Array.isArray(data.drafts)) {
          const restoredDrafts = await Promise.all(data.drafts.map(async (item) => ({ ...item, mediaItems: await restoreLocalMediaList(item.mediaItems || [], "url") })));
          setDrafts(restoredDrafts);
        }
        if (Array.isArray(data.scheduledPosts)) {
          const restoredSchedule = await Promise.all(data.scheduledPosts.map(async (item) => {
            const mediaItems = await restoreLocalMediaList(item.mediaItems || [], "url");
            return { ...item, mediaItems, image: item.image || mediaItems[0]?.url || "" };
          }));
          setScheduledPosts(restoredSchedule);
        }
        if (Array.isArray(data.savedVideoProjects)) setSavedVideoProjects(data.savedVideoProjects);
        if (Array.isArray(data.storyArchive)) {
          const restoredArchive = await Promise.all(data.storyArchive.map((story) => restoreLocalMediaField(story, "media")));
          setStoryArchive(restoredArchive.filter((story) => !isLegacySampleStory(story)));
        }
        if (Array.isArray(data.highlights)) {
          const restoredHighlights = await Promise.all(data.highlights.map(async (highlight) => ({ ...highlight, story: highlight.story ? await restoreLocalMediaField(highlight.story, "media") : highlight.story })));
          setHighlights(restoredHighlights.filter((item) => !isLegacySampleStory(item.story || item)));
        }
        if (Array.isArray(data.watchHistory)) setWatchHistory(data.watchHistory.filter((entry) => !isLegacySampleReelKey(entry.id) && !isLegacySampleAccount(entry.authorId || entry.author)));
        if (Array.isArray(data.blockedUsers)) setBlockedUsers(data.blockedUsers);
        if (Array.isArray(data.restrictedUsers)) setRestrictedUsers(data.restrictedUsers);
        if (data.privacySettings) setPrivacySettings(data.privacySettings);
        if (data.notificationSettings) setNotificationSettings(data.notificationSettings);
        if (Array.isArray(data.closeFriends)) setCloseFriends(data.closeFriends.filter((id) => !isLegacySampleAccount(id)));
        if (data.profileLink) setProfileLink(data.profileLink);
        if (data.profileBanner) setProfileBanner(data.profileBanner);
        if (data.profileBannerMediaKey) {
          setProfileBannerMediaKey(data.profileBannerMediaKey);
          try { setProfileBanner(await restoreSocialityMedia(data.profileBannerMediaKey)); }
          catch (mediaError) { console.warn("Bannière du profil indisponible", mediaError); setProfileBanner(""); setProfileBannerMediaKey(""); }
        }
        if (data.contactNicknames) setContactNicknames(stripLegacySampleMap(data.contactNicknames));
      }
    } catch (error) {
      console.warn("SOCIALITY : impossible de restaurer les données locales.", error);
    } finally {
      setHydrated(true);
    }
    };
    // IndexedDB can be slow or unavailable on some browsers/devices. Do not
    // let restoring old local media block the first render indefinitely.
    const hydrationFallback = window.setTimeout(() => {
      console.warn("SOCIALITY_LOCAL_HYDRATION_SLOW: lancement avec les données locales disponibles.");
      setHydrated(true);
    }, 3000);
    restoreLocalState().finally(() => window.clearTimeout(hydrationFallback));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    const loadServerState = async () => {
      setServerAuthStatus("checking");
      setServerDataStatus("loading");
      let authenticatedUser = null;
      // Once /api/auth/me has positively identified the account, later
      // optional startup work must never downgrade that valid session to
      // "unavailable". The old shared catch incorrectly treated any later
      // browser/bootstrap exception as an authentication failure.
      let serverSessionConfirmed = false;
      try {
        // A session endpoint that never answers must not keep the branded
        // startup screen visible. The request helper has its own network timeout;
        // this shorter UI guard also releases the boot state deterministically.
        let authGuardTimer = null;
        const auth = await Promise.race([
          socialityRequest("/api/auth/me", { method: "GET" }),
          new Promise((_, reject) => {
            authGuardTimer = window.setTimeout(() => {
              const error = new Error("La vérification de session prend trop de temps.");
              error.code = "SOCIALITY_AUTH_BOOT_TIMEOUT";
              reject(error);
            }, 10000);
          }),
        ]).finally(() => {
          if (authGuardTimer !== null) window.clearTimeout(authGuardTimer);
        });
        authenticatedUser = mapServerUser(auth.user);
        if (!authenticatedUser?.id) {
          const invalidAuth = new Error("La réponse de vérification de session ne contient pas d'utilisateur valide.");
          invalidAuth.code = "SOCIALITY_AUTH_RESPONSE_INVALID";
          invalidAuth.status = 503;
          throw invalidAuth;
        }
        serverSessionConfirmed = true;
        if (!cancelled) {
          // Commit the server-authenticated identity immediately, before any
          // local storage, profile decoration, or optional data restoration.
          // This state is authoritative because /api/auth/me returned 200.
          const normalizedRole = String(authenticatedUser.role || "user").toLowerCase().replace(/[ _]/g, "-");
          setServerUserId(authenticatedUser.id);
          setAdminEnabled(["admin", "semi-admin", "semiadmin", "super-admin", "superadmin"].includes(normalizedRole));
          setProfile({ ...authenticatedUser, avatar: authenticatedUser.avatar || "" });
          setProfileDraft({ name: authenticatedUser.name, handle: authenticatedUser.handle, nickname: "", bio: authenticatedUser.bio || "", links: "", accountType: authenticatedUser.accountType || "personal", isPrivate: authenticatedUser.isPrivate === true });
          setServerAuthStatus("authenticated");

          let previousAccount = null;
          try { previousAccount = window.localStorage.getItem(ACTIVE_ACCOUNT_KEY); }
          catch (storageError) { console.warn("SOCIALITY_ACTIVE_ACCOUNT_STORAGE_READ_FAILED", storageError?.name || "StorageError"); }
          if (previousAccount !== authenticatedUser.id) {
            setSaved({});
            setStoryArchive([]); setHighlights([]); setCloseFriends([]); setActiveStory(null); setModal("");
            // Never carry a previous account's private appearance media into a new account.
            setWallpaperServerMediaId(""); setWallpaperMediaKey(""); setWallpaperMediaType(""); setWallpaperMediaUrl("");
            setWallpaperStyle("fond-2"); setWallpaperScope("global"); setWallpaperTargetPage("Accueil");
            setWallpaperAdjustments(DEFAULT_WALLPAPER_ADJUSTMENTS); setAppearancePalette(DEFAULT_APPEARANCE_PALETTE); setAppearancePaletteEnabled(false);
            setFontFamily("manrope"); setFontScale(100); setButtonRadius(14);
            setThemePreference("dark"); setWallpaperTone("dark"); setWallpaperDetectedTone("dark");
            setAccentColor("#8f8f8f"); setNavGlassOpacity(64); setNavGlassBlur(28); setUiDensity("comfortable"); setFontStyle("system"); setCardRadius(22); setSavedThemes([]); setPageBackgrounds({});
          }
          // These interactions do not have persistence routes yet. Never display stale local values as server data.
          setLiked({}); setFollowing({}); setFollowingAccounts([]); setFollowersAccounts([]); setComments({}); setCommentsLoaded({}); setCommentsLoading({}); setUnread({});
          setPostReactions({}); setReposts({}); setReelLikes({}); setReelComments({});
          setCommunities([]); setCommunityPosts([]); setEvents([]); setReports([]);
          setSubscriptionTier("Free");
          try { window.localStorage.setItem(ACTIVE_ACCOUNT_KEY, authenticatedUser.id); }
          catch (storageError) { console.warn("SOCIALITY_ACTIVE_ACCOUNT_STORAGE_WRITE_FAILED", storageError?.name || "StorageError"); }
          setActiveChat("");
          setChatContacts([]);
          setChatMessages({});
          setMessagesLoadError("");
          setFollowsLoadError("");
          setCommunities([]); setCommunityPosts([]); setEvents([]);
          setAlgoFirstRunReplayOnly(false);
          setAlgoOnboardingComplete(false);
          setAlgoInterests([]);
          setAlgoUsageStyle("explorer");
          const firstRunPrefix = `sociality:first-run:v1:${authenticatedUser.id}`;
          let localFirstRunDone = false;
          let localIntroSeen = false;
          try {
            localFirstRunDone = window.localStorage.getItem(`${firstRunPrefix}:complete`) === "1";
            localIntroSeen = window.localStorage.getItem(`${firstRunPrefix}:intro`) === "1";
          } catch {}
          setShowBrandIntro(false);
          setShowAlgoFirstRun(false);
          try {
            const [preferencesResult, profileResult] = await Promise.allSettled([
              socialityRequest("/api/preferences", { method: "GET" }),
              socialityRequest("/api/profile", { method: "GET" }),
            ]);
            if (!cancelled) {
              if (profileResult.status === "fulfilled") {
                const remoteProfile = profileResult.value.user || {};
                if (profileResult.value.profileCustomizationConfigured === true) {
                  setProfileAppearance(remoteProfile.profileCustomization || DEFAULT_PROFILE_APPEARANCE);
                }
                setProfileBanner(remoteProfile.bannerUrl || "");
                setProfileBannerMediaKey("");
                setProfile((current) => ({ ...current, ...mapServerUser(remoteProfile), bannerUrl: remoteProfile.bannerUrl || "", profileLinks: Array.isArray(remoteProfile.profileLinks) ? remoteProfile.profileLinks : [], profileSections: Array.isArray(remoteProfile.profileSections) ? remoteProfile.profileSections : [] }));
                setProfileDraft((current) => ({ ...current, accountType: remoteProfile.accountType || remoteProfile.account_type || current.accountType || "personal", isPrivate: remoteProfile.isPrivate === true || remoteProfile.is_private === true, links: profileLinksToDraft(remoteProfile.profileLinks) }));
              }
              if (preferencesResult.status === "fulfilled") {
                const remotePreferences = preferencesResult.value;
                const remoteAppearance = remotePreferences.preferences || {};
                appearanceSyncRef.current.revision = Number(remotePreferences.revision || 1);
                appearanceSyncRef.current.lastSynced = remotePreferences.initialized === true ? JSON.stringify(remoteAppearance) : "";
                appearanceSyncRef.current.ready = true;
                if (remotePreferences.initialized === true) applyAppearancePreferences(remoteAppearance);
                setAppearanceSyncStatus(remotePreferences.initialized === true ? "synced" : "syncing");
                setAppearanceSyncTick((value) => value + 1);
              } else {
                appearanceSyncRef.current.ready = false;
                setAppearanceSyncStatus("unavailable");
                const preferenceError = preferencesResult.reason;
                console.warn("SOCIALITY_APPEARANCE_SYNC_UNAVAILABLE", preferenceError?.status || "network");
              }
              // The profile endpoint is authoritative for the public profile designer.
              // Preferences also carry a copy for cross-device restore; keep the latest profile copy.
              if (profileResult.status === "fulfilled" && profileResult.value.profileCustomizationConfigured === true) {
                setProfileAppearance(profileResult.value.user?.profileCustomization || DEFAULT_PROFILE_APPEARANCE);
              }
              const storedAppearance = preferencesResult.status === "fulfilled" ? (preferencesResult.value.preferences || {}) : {};
              const serverFirstRunDone = Boolean(authenticatedUser.onboardingCompletedAt || authenticatedUser.onboardingCompleted);
              const remoteFirstRunDone = storedAppearance.algoOnboardingComplete === true;
              if (serverFirstRunDone || remoteFirstRunDone || localFirstRunDone) {
                if (!serverFirstRunDone && (remoteFirstRunDone || localFirstRunDone)) {
                  try { await socialityRequest("/api/profile", { method: "PATCH", body: { onboardingCompleted: true } }); }
                  catch (syncError) { console.warn("SOCIALITY_ONBOARDING_MARKER_SYNC_FAILED", syncError?.status || "network"); }
                }
                setAlgoOnboardingComplete(true);
                try { window.localStorage.setItem("sociality:first-run:v1:device:intro", "1"); } catch {}
                setShowBrandIntro(false);
                setShowAlgoFirstRun(false);
              } else if (localIntroSeen) {
                setAlgoOnboardingComplete(false);
                setShowBrandIntro(false);
                setShowAlgoFirstRun(true);
              } else {
                setAlgoOnboardingComplete(false);
                setShowBrandIntro(true);
                setShowAlgoFirstRun(false);
              }
            }
          } catch (preferenceError) {
            if (!cancelled) {
              appearanceSyncRef.current.ready = false;
              setAppearanceSyncStatus("unavailable");
              console.warn("SOCIALITY_APPEARANCE_SYNC_UNAVAILABLE", preferenceError?.status || "network");
              if (!localFirstRunDone) {
                if (localIntroSeen) setShowAlgoFirstRun(true);
                else setShowBrandIntro(true);
              }
            }
          }
          try {
            const relationshipData = await socialityRequest("/api/follows", { method: "GET" });
            if (!cancelled) {
              const toAccount = (row) => ({
                id: String(row.id), username: row.username || "",
                name: row.displayName || row.display_name || row.username || "Membre",
                nickname: "", handle: row.username ? `@${row.username}` : "",
                avatar: row.avatarUrl || row.avatar_url || "", bio: row.bio || "", serverBacked: true,
              });
              const nextFollowingAccounts = Array.isArray(relationshipData.following) ? relationshipData.following.map(toAccount) : [];
              const nextFollowersAccounts = Array.isArray(relationshipData.followers) ? relationshipData.followers.map(toAccount) : [];
              const nextPending = Array.isArray(relationshipData.pendingRequests) ? relationshipData.pendingRequests.map(toAccount) : [];
              const followLookup = {};
              const pendingLookup = {};
              for (const account of nextFollowingAccounts) {
                followLookup[account.id] = true;
                if (account.username) followLookup[account.username] = true;
                if (account.handle) followLookup[account.handle] = true;
                if (account.name) followLookup[account.name] = true;
              }
              for (const account of nextPending) {
                pendingLookup[account.id] = true;
                if (account.username) pendingLookup[account.username] = true;
                if (account.handle) pendingLookup[account.handle] = true;
                if (account.name) pendingLookup[account.name] = true;
              }
              setFollowingAccounts(nextFollowingAccounts);
              setFollowersAccounts(nextFollowersAccounts);
              setFollowing(followLookup);
              setPendingFollowing(pendingLookup);
              setFollowsLoadError("");
            }
          } catch (relationshipError) {
            if (!cancelled) {
              setFollowsLoadError(relationshipError?.message || "Les abonnements n'ont pas pu être chargés. Vérifie le schéma SOCIALITY.");
              console.warn("SOCIALITY_FOLLOWS_UNAVAILABLE", { status: relationshipError?.status || 0, code: relationshipError?.code || relationshipError?.payload?.code || "network", payload: relationshipError?.payload || null });
            }
          }
          try {
            const closeFriendsResult = await socialityRequest("/api/close-friends", { method: "GET" });
            if (!cancelled) setCloseFriends(Array.isArray(closeFriendsResult.friends) ? closeFriendsResult.friends.map(String) : []);
          } catch (closeFriendsError) {
            if (!cancelled) console.warn("SOCIALITY_CLOSE_FRIENDS_UNAVAILABLE", closeFriendsError?.status || "network");
          }
          try {
            const archiveResult = await socialityRequest("/api/stories?archive=1", { method: "GET" });
            if (!cancelled) setStoryArchive((Array.isArray(archiveResult.stories) ? archiveResult.stories : []).map(mapServerStory));
          } catch (archiveError) {
            if (!cancelled) console.warn("SOCIALITY_STORY_ARCHIVE_UNAVAILABLE", archiveError?.status || "network");
          }
          try {
            const highlightsResult = await socialityRequest("/api/story-highlights", { method: "GET" });
            if (!cancelled) setHighlights((Array.isArray(highlightsResult.highlights) ? highlightsResult.highlights : []).map((item) => ({
              id: String(item.id), title: item.title || "Souvenir", story: mapServerStory(item.story || {}), serverBacked: true,
            })));
          } catch (highlightsError) {
            if (!cancelled) console.warn("SOCIALITY_STORY_HIGHLIGHTS_UNAVAILABLE", highlightsError?.status || "network");
          }
        }
      } catch (error) {
        if (cancelled) return;
        if (serverSessionConfirmed && authenticatedUser?.id) {
          // The session endpoint already returned a valid account. A failure
          // in a later startup task (for example browser storage or optional
          // personalization) is not an authentication failure and must not
          // lock messaging/follows or display the false session warning.
          const normalizedRole = String(authenticatedUser.role || "user").toLowerCase().replace(/[ _]/g, "-");
          setServerUserId(authenticatedUser.id);
          setAdminEnabled(["admin", "semi-admin", "semiadmin", "super-admin", "superadmin"].includes(normalizedRole));
          setProfile({ ...authenticatedUser, avatar: authenticatedUser.avatar || "" });
          setProfileDraft({ name: authenticatedUser.name, handle: authenticatedUser.handle, nickname: "", bio: authenticatedUser.bio || "", links: "", accountType: authenticatedUser.accountType || "personal", isPrivate: authenticatedUser.isPrivate === true });
          setServerAuthStatus("authenticated");
          console.warn("SOCIALITY_AUTHENTICATED_STARTUP_PARTIAL", {
            stage: "post-auth-bootstrap",
            code: error?.code || error?.status || error?.name || "UNKNOWN",
            message: String(error?.message || error).slice(0, 180),
          });
        } else {
          setServerUserId("");
          setAdminEnabled(false);
          setCloseFriends([]); setStoryArchive([]); setHighlights([]); setActiveStory(null);
        setActiveChat("");
        setChatContacts([]); setChatMessages({}); setMessageRequests([]);
        setLiked({}); setSaved({}); setFollowing({}); setFollowingAccounts([]); setFollowersAccounts([]); setPendingFollowing({}); setComments({}); setCommentsLoaded({}); setCommentsLoading({}); setUnread({});
        setPostReactions({}); setReposts({}); setReelLikes({}); setReelComments({});
        setCommunities([]); setCommunityPosts([]); setEvents([]); setReports([]);
        setSubscriptionTier("Free");
        setProfile(currentUser);
        setProfileDraft({ name: currentUser.name, handle: currentUser.handle, nickname: "", bio: currentUser.bio, links: "", accountType: currentUser.accountType || "personal" });
        const authIsGuest = error?.status === 401;
        setServerAuthStatus(authIsGuest ? "guest" : "unavailable");
        if (authIsGuest) {
          let deviceIntroSeen = false;
          let deviceGuideDone = false;
          try {
            deviceIntroSeen = window.localStorage.getItem("sociality:first-run:v1:device:intro") === "1";
            deviceGuideDone = window.localStorage.getItem("sociality:first-run:v1:device:complete") === "1";
          } catch {}
          if (deviceGuideDone) {
            setShowBrandIntro(false);
            setShowAlgoFirstRun(false);
          } else if (deviceIntroSeen) {
            setShowBrandIntro(false);
            setShowAlgoFirstRun(true);
          } else {
            setShowBrandIntro(true);
            setShowAlgoFirstRun(false);
          }
        }
        }
      }

      try {
        const [postsResult, storiesResult] = await Promise.all([
          socialityRequest("/api/posts", { method: "GET" }),
          socialityRequest("/api/stories", { method: "GET" }),
        ]);
        if (!cancelled) {
          const publicPosts = Array.isArray(postsResult.posts) ? postsResult.posts.map((row) => mapServerPost(row, authenticatedUser?.id)) : [];
          const activeStories = Array.isArray(storiesResult.stories) ? storiesResult.stories.map(mapServerStory) : [];
          // The PostgreSQL feed is canonical; browser demo snapshots never enter the public feed.
          setPosts(publicPosts);
          setPostsNextCursor(postsResult.nextCursor || null);
          setLiked(Object.fromEntries(publicPosts.filter((post) => post.likedByMe).map((post) => [post.id, true])));
          setStories(activeStories);
        }
      } catch (error) {
        if (!cancelled) {
          // Keep the last known-good feed on transient API/DB errors. Never
          // replace valid content with an empty array just because a read failed.
          setServerDataStatus("unavailable");
          console.warn("SOCIALITY_INITIAL_FEED_READ_FAILED", {
            status: error?.status || 0,
            code: error?.payload?.code || error?.code || "NETWORK_ERROR",
            relation: error?.payload?.relation || null,
          });
        }
      }

      if (authenticatedUser) {
        try {
          const result = await socialityRequest("/api/conversations", { method: "GET" });
          if (!cancelled) {
            const conversations = Array.isArray(result.conversations) ? result.conversations.map(mapServerConversation) : [];
            setChatContacts(conversations);
            setChatMessages({});
            setActiveChat("");
            setMessagesLoadError("");
            setServerDataStatus((current) => current === "unavailable" ? current : "ready");
          }
        } catch (conversationError) {
          if (!cancelled) {
            setMessagesLoadError(conversationError?.message || "La messagerie n'a pas pu charger ses conversations.");
            setServerDataStatus("partial");
            console.warn("SOCIALITY_CONVERSATION_LIST_UNAVAILABLE", { status: conversationError?.status || 0, code: conversationError?.code || conversationError?.payload?.code || "network", payload: conversationError?.payload || null });
          }
        }
      } else if (!cancelled) {
        setChatContacts([]);
        setChatMessages({});
        setServerDataStatus((current) => current === "unavailable" ? current : "ready");
      }
    };
    loadServerState();
    return () => { cancelled = true; };
  }, [hydrated]);

  useEffect(() => {
    if (serverAuthStatus !== "authenticated" || !serverUserId) {
      setCreatorStats(null);
      return undefined;
    }
    let cancelled = false;
    socialityRequest("/api/creator/overview", { method: "GET" })
      .then((result) => { if (!cancelled) setCreatorStats(result); })
      .catch((error) => {
        if (!cancelled) {
          setCreatorStats(null);
          console.warn("SOCIALITY_CREATOR_STATS_UNAVAILABLE", error?.status || "network");
        }
      });
    return () => { cancelled = true; };
  }, [serverAuthStatus, serverUserId]);

  useEffect(() => {
    if (serverAuthStatus !== "authenticated" || !activeChat) return undefined;
    let cancelled = false;
    let inFlight = false;
    const loadMessages = async (announceFailure = false) => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const result = await socialityRequest(`/api/conversations/${encodeURIComponent(activeChat)}/messages`, { method: "GET" });
        if (cancelled) return;
        const messages = Array.isArray(result.messages) ? result.messages.map((row) => mapServerMessage(row, serverUserId)) : [];
        setMessagesLoadError("");
        setChatMessages((current) => ({ ...current, [activeChat]: messages }));
        setUnread((current) => ({ ...current, [activeChat]: 0 }));
      } catch (error) {
        if (!cancelled) {
          setMessagesLoadError(error?.message || "Impossible de charger cette conversation.");
          if (announceFailure) notify(error?.message || "Impossible de charger cette conversation.");
        }
      } finally {
        inFlight = false;
      }
    };
    void loadMessages(true);
    // A lightweight refresh keeps text conversations reasonably current without claiming WebSocket delivery.
    const refreshTimer = window.setInterval(() => { void loadMessages(false); }, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, [serverAuthStatus, serverUserId, activeChat]);

  const refreshServerFeed = async ({ silent = false } = {}) => {
    if (feedRefreshInFlightRef.current) return false;
    feedRefreshInFlightRef.current = true;
    setServerRefreshing(true);
    try {
      const [postsResult, storiesResult] = await Promise.allSettled([
        socialityRequest("/api/posts?limit=60", { method: "GET" }),
        socialityRequest("/api/stories", { method: "GET" }),
      ]);
      if (postsResult.status === "rejected") throw postsResult.reason;

      const payload = postsResult.value;
      const nextPosts = (Array.isArray(payload.posts) ? payload.posts : []).map((row) => mapServerPost(row, serverUserId));
      const deletedIds = new Set((Array.isArray(payload.deletedPostIds) ? payload.deletedPostIds : []).map(String));
      // A successful response is the canonical visibility/deletion snapshot.
      // Keep local-only items, but never preserve old server rows that may have
      // become private/deleted since the previous fetch.
      setPosts((current) => [
        ...current.filter((post) => !post.serverBacked),
        ...nextPosts.filter((post) => !deletedIds.has(String(post.id))),
      ].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
      setPostsNextCursor(payload.nextCursor || null);
      setLiked((current) => ({
        ...current,
        ...Object.fromEntries(nextPosts.map((post) => [post.id, post.likedByMe === true])),
      }));
      setSaved((current) => ({
        ...current,
        ...Object.fromEntries(nextPosts.map((post) => [post.id, post.savedByMe === true])),
      }));
      const openCommentPostIds = Object.entries(commentsOpen).filter(([, isOpen]) => isOpen).map(([id]) => id);
      if (openCommentPostIds.length) {
        const commentResults = await Promise.allSettled(openCommentPostIds.map((id) =>
          socialityRequest(`/api/posts/${encodeURIComponent(id)}/comments`, { method: "GET" }),
        ));
        commentResults.forEach((entry, index) => {
          if (entry.status !== "fulfilled") return;
          const id = openCommentPostIds[index];
          const items = Array.isArray(entry.value.comments) ? entry.value.comments.map((row) => ({
            id: String(row.id), author: row.display_name || row.displayName || row.username || "Membre",
            username: row.username || "", avatar: row.avatar_url || row.avatarUrl || "",
            text: String(row.content || row.text || ""), createdAt: row.created_at || row.createdAt || null,
            replies: [], serverBacked: true,
          })) : [];
          setComments((current) => ({ ...current, [id]: items }));
          setCommentsLoaded((current) => ({ ...current, [id]: true }));
        });
      }
      if (storiesResult.status === "fulfilled") {
        setStories((Array.isArray(storiesResult.value.stories) ? storiesResult.value.stories : []).map(mapServerStory));
      } else {
        console.warn("SOCIALITY_STORIES_REFRESH_FAILED", storiesResult.reason?.status || "network");
      }
      if (!silent) notify("Le fil SOCIALITY a été actualisé.");
      return true;
    } catch (error) {
      console.warn("SOCIALITY_FEED_REFRESH_FAILED", {
        status: error?.status || 0,
        code: error?.payload?.code || error?.code || "NETWORK_ERROR",
        relation: error?.payload?.relation || null,
        missingRelations: error?.payload?.missingRelations || [],
      });
      if (!silent) notify(error?.message || "Actualisation impossible. Ton contenu déjà chargé est conservé.");
      return false;
    } finally {
      feedRefreshInFlightRef.current = false;
      setServerRefreshing(false);
    }
  };
  refreshServerFeedRef.current = refreshServerFeed;

  const loadMoreServerPosts = async () => {
    if (!postsNextCursor || postsLoadingMoreRef.current) return;
    postsLoadingMoreRef.current = true;
    setPostsLoadingMore(true);
    try {
      const result = await socialityRequest(`/api/posts?limit=60&cursor=${encodeURIComponent(postsNextCursor)}`, { method: "GET" });
      const deletedIds = new Set((Array.isArray(result.deletedPostIds) ? result.deletedPostIds : []).map(String));
      const incoming = (Array.isArray(result.posts) ? result.posts : []).map((row) => mapServerPost(row, serverUserId));
      setPosts((current) => {
        const merged = new Map(current.map((post) => [String(post.id), post]));
        for (const post of incoming) merged.set(String(post.id), post);
        for (const id of deletedIds) merged.delete(id);
        return [...merged.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      });
      setPostsNextCursor(result.nextCursor || null);
    } catch (error) {
      notify(error?.message || "Impossible de charger les publications suivantes.");
    } finally {
      postsLoadingMoreRef.current = false;
      setPostsLoadingMore(false);
    }
  };

  // Poll only while the page is visible. Focus/visibility transitions trigger
  // one immediate sync; interval polling is a fallback rather than a fake socket.
  useEffect(() => {
    if (serverAuthStatus !== "authenticated" || !serverUserId) return undefined;
    let cancelled = false;
    const syncVisiblePage = ({ includeReels = false } = {}) => {
      if (cancelled || document.visibilityState === "hidden") return;
      if ((page === "Accueil" && window.scrollY < 360) || page === "Enregistrés" || page === "Profil") {
        void refreshServerFeedRef.current?.({ silent: true });
        if (page === "Profil") {
          socialityRequest("/api/profile", { method: "GET" }).then((result) => {
            if (!cancelled && result.user) setProfile((current) => ({ ...current, ...mapServerUser(result.user) }));
          }).catch((error) => console.warn("SOCIALITY_PROFILE_REFRESH_FAILED", error?.status || "network"));
          socialityRequest("/api/follows", { method: "GET" }).then((result) => {
            if (cancelled) return;
            setFollowing((current) => ({
              ...current,
              ...Object.fromEntries((Array.isArray(result.following) ? result.following : []).map((item) => [String(item.id), true])),
            }));
          }).catch((error) => console.warn("SOCIALITY_RELATIONSHIPS_REFRESH_FAILED", error?.status || "network"));
        }
      }
      if (includeReels && page === "Réels") setReelsRetryToken((value) => value + 1);
    };
    const timer = window.setInterval(() => syncVisiblePage({ includeReels: page === "Réels" && !reelPaused }), 45_000);
    const onFocus = () => syncVisiblePage({ includeReels: true });
    const onVisibility = () => { if (document.visibilityState === "visible") syncVisiblePage({ includeReels: true }); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [page, serverAuthStatus, serverUserId, reelPaused]);

  // Mobile pull-to-refresh: activate only when the document/main feed is at
  // scroll-top and the gesture is clearly downward, never inside a video/Reel.
  useEffect(() => {
    if (page !== "Accueil" || serverAuthStatus !== "authenticated") return undefined;
    const onTouchStart = (event) => {
      if (event.touches?.length !== 1 || event.target?.closest?.("video, input, textarea, select, button, [role=dialog]")) return;
      const main = event.target?.closest?.("main");
      if (window.scrollY <= 3 && (!main || main.scrollTop <= 3)) pullToRefreshStartRef.current = event.touches[0].clientY;
      else pullToRefreshStartRef.current = null;
    };
    const onTouchEnd = (event) => {
      const start = pullToRefreshStartRef.current;
      pullToRefreshStartRef.current = null;
      if (start == null || !event.changedTouches?.length) return;
      const delta = event.changedTouches[0].clientY - start;
      if (delta >= 85 && window.scrollY <= 3) void refreshServerFeedRef.current?.({ silent: true });
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      pullToRefreshStartRef.current = null;
    };
  }, [page, serverAuthStatus]);

  const hasPendingFeedVideo = posts.some((post) => post.mediaType === "video" &&
    (post.mediaItems || []).some((media) => ["queued", "processing"].includes(String(media.processingStatus || "").toLowerCase())));

  useEffect(() => {
    if (page !== "Accueil" || serverAuthStatus !== "authenticated" || !serverUserId || !hasPendingFeedVideo) return undefined;
    let cancelled = false;
    let inFlight = false;
    let attempts = 0;
    const refreshOptimizedMedia = async () => {
      if (cancelled || inFlight || attempts >= 36 || document.visibilityState !== "visible") return;
      inFlight = true;
      attempts += 1;
      try {
        const result = await socialityRequest("/api/posts?limit=60", { method: "GET" });
        if (cancelled) return;
        const nextPosts = (Array.isArray(result.posts) ? result.posts : []).map((row) => mapServerPost(row, serverUserId));
        setPosts((current) => [
          ...current.filter((post) => !post.serverBacked),
          ...nextPosts,
        ].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
        // The server feed remains canonical; no browser-only feed cache is written here.
      } catch (error) {
        console.debug("SOCIALITY_VIDEO_OPTIMIZATION_POLL_FAILED", { code: error?.code || error?.payload?.code || null });
      } finally { inFlight = false; }
    };
    const timer = window.setInterval(() => { void refreshOptimizedMedia(); }, 10000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [page, serverAuthStatus, serverUserId, hasPendingFeedVideo]);

  const refreshServerRelationships = async () => {
    const result = await socialityRequest("/api/follows", { method: "GET" });
    const toAccount = (row) => ({
      id: String(row.id), username: row.username || "",
      name: row.displayName || row.display_name || row.username || "Membre",
      nickname: "", handle: row.username ? `@${row.username}` : "",
      avatar: row.avatarUrl || row.avatar_url || "", bio: row.bio || "", serverBacked: true,
    });
    const nextFollowingAccounts = Array.isArray(result.following) ? result.following.map(toAccount) : [];
    const nextFollowersAccounts = Array.isArray(result.followers) ? result.followers.map(toAccount) : [];
    const nextPending = Array.isArray(result.pendingRequests) ? result.pendingRequests.map(toAccount) : [];
    const lookup = {};
    const pendingLookup = {};
    for (const account of nextFollowingAccounts) {
      lookup[account.id] = true;
      if (account.username) lookup[account.username] = true;
      if (account.handle) lookup[account.handle] = true;
      if (account.name) lookup[account.name] = true;
    }
    for (const account of nextPending) {
      pendingLookup[account.id] = true;
      if (account.username) pendingLookup[account.username] = true;
      if (account.handle) pendingLookup[account.handle] = true;
      if (account.name) pendingLookup[account.name] = true;
    }
    setFollowingAccounts(nextFollowingAccounts);
    setFollowersAccounts(nextFollowersAccounts);
    setFollowsLoadError("");
    setFollowing(lookup);
    setPendingFollowing(pendingLookup);
    return { following: nextFollowingAccounts, followers: nextFollowersAccounts, pendingRequests: nextPending };
  };

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2 || page === "Réels") {
      setSearchUsers([]);
      setSearchError("");
      setSearchLoading(false);
      return undefined;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const result = await socialityRequest(`/api/users/search?q=${encodeURIComponent(query)}`, { method: "GET" });
        if (cancelled) return;
        setSearchError("");
        setSearchUsers((Array.isArray(result.users) ? result.users : []).map((row) => ({
          id: String(row.id), username: row.username || "",
          name: row.display_name || row.displayName || row.username || "Membre",
          handle: row.username ? `@${row.username}` : "",
          avatar: row.avatar_url || row.avatarUrl || "", bio: row.bio || "", serverBacked: true,
        })));
      } catch (error) {
        if (!cancelled) {
          setSearchUsers([]);
          setSearchError(error?.message || "La recherche est temporairement indisponible.");
          if (error?.status !== 401) console.warn("SOCIALITY_SEARCH_UNAVAILABLE", { status: error?.status || 0, code: error?.code || error?.payload?.code || "network", payload: error?.payload || null });
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 260);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [search, page]);

  useEffect(() => {
    if (page !== "Découvrir") return undefined;
    let cancelled = false;
    const requestId = ++discoverRequestRef.current;
    setDiscoverData({ posts: [], creators: [], topics: [], generatedAt: null });
    setDiscoverNextCursor(null);
    setDiscoverHasMore(false);
    setDiscoverLoading(true);
    setDiscoverError("");
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: discoverQuery.trim(), mode: discoverMode, limit: "24" });
        const result = await socialityRequest(`/api/discover?${params.toString()}`, { method: "GET" });
        if (cancelled || requestId !== discoverRequestRef.current) return;
        setDiscoverData({
          posts: Array.isArray(result.posts) ? result.posts.map((row) => mapServerPost(row, serverUserId)) : [],
          creators: Array.isArray(result.creators) ? result.creators : [],
          topics: Array.isArray(result.topics) ? result.topics : [],
          generatedAt: result.generatedAt || null,
        });
        setDiscoverNextCursor(result.nextCursor || null);
        setDiscoverHasMore(result.hasMore === true);
      } catch (error) {
        if (!cancelled && requestId === discoverRequestRef.current) {
          setDiscoverError(error?.message || "Discover est momentanément indisponible.");
          setDiscoverData({ posts: [], creators: [], topics: [], generatedAt: null });
        }
      } finally {
        if (!cancelled && requestId === discoverRequestRef.current) setDiscoverLoading(false);
      }
    }, 220);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [page, discoverQuery, discoverMode, serverUserId, discoverRefresh]);

  const loadMoreDiscover = async () => {
    if (!discoverHasMore || !discoverNextCursor || discoverLoadingMore) return;
    const requestId = discoverRequestRef.current;
    setDiscoverLoadingMore(true);
    try {
      const params = new URLSearchParams({ q: discoverQuery.trim(), mode: discoverMode, cursor: discoverNextCursor, limit: "24" });
      const result = await socialityRequest(`/api/discover?${params.toString()}`, { method: "GET" });
      if (requestId !== discoverRequestRef.current) return;
      setDiscoverData((current) => ({
        ...current,
        posts: [...current.posts, ...(Array.isArray(result.posts) ? result.posts.map((row) => mapServerPost(row, serverUserId)) : [])],
        generatedAt: result.generatedAt || current.generatedAt,
      }));
      setDiscoverNextCursor(result.nextCursor || null);
      setDiscoverHasMore(result.hasMore === true);
    } catch (error) {
      notify(error?.message || "Impossible de charger davantage de publications.");
    } finally {
      setDiscoverLoadingMore(false);
    }
  };

  const hideDiscoverPost = async (post) => {
    if (!post?.id) return;
    try {
      await socialityRequest("/api/discover/hidden", { method: "POST", body: { postId: canonicalPostId(post) } });
      setDiscoverData((current) => ({ ...current, posts: current.posts.filter((item) => String(item.id) !== String(post.id)) }));
      notify("Publication masquée de tes découvertes.");
    } catch (error) {
      notify(error?.message || "Impossible de masquer cette publication.");
    }
  };

  const resetDiscoverHidden = async () => {
    try {
      await socialityRequest("/api/discover/hidden", { method: "DELETE", body: {} });
      setDiscoverRefresh((value) => value + 1);
      notify("Tes contenus masqués ont été réinitialisés.");
    } catch (error) {
      notify(error?.message || "Réinitialisation impossible.");
    }
  };

  const loadPostComments = async (postId, force = false) => {
    const id = canonicalPostId(postId);
    const knownPost = [...posts, ...(discoverData.posts || []), ...reelServerPosts].find((item) => canonicalPostId(item) === id);
    if (knownPost && !knownPost.serverBacked) { setCommentsLoaded((current) => ({ ...current, [id]: true })); return; }
    if (!force && (commentsLoaded[id] || commentsLoading[id])) return;
    setCommentsLoading((current) => ({ ...current, [id]: true }));
    try {
      const result = await socialityRequest(`/api/posts/${encodeURIComponent(id)}/comments`, { method: "GET" });
      const items = Array.isArray(result.comments) ? result.comments.map((row) => ({
        id: String(row.id), author: row.display_name || row.displayName || row.username || "Membre",
        username: row.username || "", avatar: row.avatar_url || row.avatarUrl || "",
        text: String(row.content || row.text || ""), createdAt: row.created_at || row.createdAt || null,
        replies: [], serverBacked: true,
      })) : [];
      setComments((current) => ({ ...current, [id]: items }));
      setCommentsLoaded((current) => ({ ...current, [id]: true }));
    } catch (error) {
      if (!(await reconcileMissingPost(id, error))) notify(error?.message || "Impossible de charger les commentaires.");
    } finally {
      setCommentsLoading((current) => ({ ...current, [id]: false }));
    }
  };

  const requireAccount = (message = "Connecte-toi pour utiliser cette fonction.") => {
    if (serverAuthStatus === "authenticated") return true;
    notify(message);
    window.setTimeout(() => { window.location.assign("/connexion"); }, 650);
    return false;
  };

  const logoutSociality = async () => {
    try {
      await socialityRequest("/api/auth/logout", { method: "POST", body: {} });
    } catch (error) {
      // Never pretend to sign out locally when the server has not confirmed it.
      // A 401 means the server already considers this session invalid.
      console.warn("SOCIALITY_LOGOUT_REQUEST_FAILED", error?.status || "network");
      if (error?.status !== 401) {
        notify("Déconnexion non confirmée par le serveur. Vérifie ta connexion puis réessaie.");
        return;
      }
    }
      setPosts([]);
      setStories([]);
      setChatContacts([]);
      setChatMessages({});
      setProfile(currentUser);
      profileViewRequestRef.current += 1;
      setProfileViewUser(null); setProfileViewPosts([]); setProfileViewLoading(false);
      setServerUserId("");
      appearanceSyncRef.current.ready = false;
      appearanceSyncRef.current.lastSynced = "";
      setAppearanceSyncStatus("local");
      setServerAuthStatus("guest");
      try { window.localStorage.removeItem(ACTIVE_ACCOUNT_KEY); } catch {}
      setLiked({}); setSaved({}); setFollowing({}); setFollowingAccounts([]); setFollowersAccounts([]); setPendingFollowing({}); setComments({}); setCommentsLoaded({}); setCommentsLoading({}); setUnread({});
      setCommunities([]); setCommunityPosts([]); setEvents([]); setNotes([]);
      setActiveChat("");
      setPage("Accueil");
      notify("Tu es déconnecté de SOCIALITY.");
      window.setTimeout(() => { window.location.assign("/connexion"); }, 300);
  };

  const buildAppearancePreferences = () => ({
    schemaVersion: 1,
    themePreference,
    wallpaperTone,
    wallpaperStyle: wallpaperStyle === "custom" && !wallpaperServerMediaId ? "fond-2" : wallpaperStyle,
    wallpaperServerMediaId,
    wallpaperMediaType: wallpaperServerMediaId ? "image" : "",
    wallpaperScope,
    wallpaperTargetPage,
    wallpaperAdjustments,
    appearancePalette,
    appearancePaletteEnabled,
    fontFamily,
    fontScale,
    buttonRadius,
    wallpaperPattern,
    wallpaperColorA,
    wallpaperColorB,
    wallpaperDetectedTone,
    ledColor,
    ledIntensity,
    ledEnabled,
    accentColor,
    navGlassOpacity,
    navGlassBlur,
    uiDensity,
    fontStyle,
    cardRadius,
    pageBackgrounds,
    profileAppearance,
    algoInterests,
    algoUsageStyle,
    algoOnboardingComplete,
    savedThemes: savedThemes.slice(0, 30).map((theme) => {
      const { wallpaperMediaKey, ...portableTheme } = theme || {};
      return { ...portableTheme, wallpaperMediaKey: "" };
    }),
  });

  const applyAppearancePreferences = (data) => {
    if (!data || typeof data !== "object") return;
    // V43 : garder une seule direction visuelle tant que le thème clair n'a pas été entièrement harmonisé.
    setThemePreference("dark");
    if (["auto", "light", "dark"].includes(data.wallpaperTone)) setWallpaperTone(data.wallpaperTone);
    if (["crown", "city", "minimal", "night", "blue-depth", "golden-hour", "design", "custom", ...Array.from({ length: 9 }, (_, index) => `fond-${index + 1}`)].includes(data.wallpaperStyle)) setWallpaperStyle(["crown", "night"].includes(data.wallpaperStyle) ? "fond-2" : data.wallpaperStyle);
    if (typeof data.wallpaperServerMediaId === "string") {
      setWallpaperServerMediaId(data.wallpaperServerMediaId);
      if (data.wallpaperServerMediaId) {
        setWallpaperMediaKey(""); setWallpaperMediaType("image");
        setWallpaperMediaUrl(`/api/preferences/media/${encodeURIComponent(data.wallpaperServerMediaId)}`);
        setWallpaperStyle("custom");
      } else {
        setWallpaperMediaKey(""); setWallpaperMediaType(""); setWallpaperMediaUrl("");
        if (data.wallpaperStyle !== "custom") setWallpaperStyle(["crown", "night"].includes(data.wallpaperStyle) ? "fond-2" : (data.wallpaperStyle || "fond-2"));
      }
    }
    if (data.wallpaperScope === "section" || data.wallpaperScope === "global") setWallpaperScope(data.wallpaperScope);
    if (APPEARANCE_PAGE_OPTIONS.includes(data.wallpaperTargetPage)) setWallpaperTargetPage(data.wallpaperTargetPage);
    if (data.wallpaperAdjustments && typeof data.wallpaperAdjustments === "object") setWallpaperAdjustments({ ...DEFAULT_WALLPAPER_ADJUSTMENTS, ...data.wallpaperAdjustments });
    if (data.appearancePalette && typeof data.appearancePalette === "object") setAppearancePalette({ ...DEFAULT_APPEARANCE_PALETTE, ...data.appearancePalette });
    setAppearancePaletteEnabled(data.appearancePaletteEnabled === true);
    if (["system", "manrope", "arial", "editorial", "mono"].includes(data.fontFamily)) setFontFamily(data.fontFamily);
    if (Number.isFinite(data.fontScale)) setFontScale(Math.min(115, Math.max(90, data.fontScale)));
    if (Number.isFinite(data.buttonRadius)) setButtonRadius(Math.min(24, Math.max(0, data.buttonRadius)));
    if (typeof data.wallpaperPattern === "string") setWallpaperPattern(data.wallpaperPattern.slice(0, 32));
    if (/^#[0-9a-f]{6}$/i.test(data.wallpaperColorA || "")) setWallpaperColorA(data.wallpaperColorA);
    if (/^#[0-9a-f]{6}$/i.test(data.wallpaperColorB || "")) setWallpaperColorB(data.wallpaperColorB);
    if (["light", "dark"].includes(data.wallpaperDetectedTone)) setWallpaperDetectedTone(data.wallpaperDetectedTone);
    if (/^#[0-9a-f]{6}$/i.test(data.ledColor || "")) setLedColor(data.ledColor);
    if (["low", "medium", "high"].includes(data.ledIntensity)) setLedIntensity(data.ledIntensity);
    if (typeof data.ledEnabled === "boolean") setLedEnabled(data.ledEnabled);
    if (/^#[0-9a-f]{6}$/i.test(data.accentColor || "")) setAccentColor(data.accentColor);
    if (Number.isFinite(data.navGlassOpacity)) setNavGlassOpacity(Math.min(88, Math.max(38, data.navGlassOpacity)));
    if (Number.isFinite(data.navGlassBlur)) setNavGlassBlur(Math.min(40, Math.max(12, data.navGlassBlur)));
    if (["compact", "comfortable", "spacious"].includes(data.uiDensity)) setUiDensity(data.uiDensity);
    if (["system", "rounded", "editorial"].includes(data.fontStyle)) setFontStyle(data.fontStyle);
    if (Number.isFinite(data.cardRadius)) setCardRadius(Math.min(30, Math.max(14, data.cardRadius)));
    if (data.pageBackgrounds && typeof data.pageBackgrounds === "object" && !Array.isArray(data.pageBackgrounds)) {
      const clean = Object.fromEntries(Object.entries(data.pageBackgrounds).filter(([key, value]) => APPEARANCE_PAGE_OPTIONS.includes(key) && PAGE_BACKGROUND_PRESETS.some((preset) => preset.id === value)));
      setPageBackgrounds(clean);
    }
    if (data.profileAppearance && typeof data.profileAppearance === "object") {
      const candidate = data.profileAppearance;
      setProfileAppearance({
        layout: ["classic", "spotlight", "minimal"].includes(candidate.layout) ? candidate.layout : "classic",
        surface: ["soft", "glass", "graphite"].includes(candidate.surface) ? candidate.surface : "soft",
        accent: /^#[0-9a-f]{6}$/i.test(candidate.accent || "") ? candidate.accent : DEFAULT_PROFILE_APPEARANCE.accent,
        showBio: candidate.showBio !== false,
        showStats: candidate.showStats !== false,
        avatarCrop: sanitizeProfileCrop(candidate.avatarCrop),
            bannerCrop: sanitizeProfileCrop(candidate.bannerCrop),
      });
    }
    if (Array.isArray(data.algoInterests)) setAlgoInterests([...new Set(data.algoInterests.filter((item) => SOCIALITY_FIRST_RUN_INTERESTS.includes(item)))]);
    if (["explorer", "creator", "community", "observer"].includes(data.algoUsageStyle)) setAlgoUsageStyle(data.algoUsageStyle);
    if (data.algoOnboardingComplete === true) setAlgoOnboardingComplete(true);
    if (Array.isArray(data.savedThemes)) setSavedThemes(data.savedThemes.slice(0, 30));
  };

  const finishAlgoFirstRun = async ({ interests, usageStyle, accountType, isPrivate }) => {
    const selectedInterests = [...new Set((Array.isArray(interests) ? interests : []).filter((item) => SOCIALITY_FIRST_RUN_INTERESTS.includes(item)))];
    const nextScores = Object.fromEntries(SOCIALITY_FIRST_RUN_INTERESTS.map((item) => [item, selectedInterests.includes(item) ? 4 : 1]));
    const nextStyle = ["explorer", "creator", "community", "observer"].includes(usageStyle) ? usageStyle : "explorer";
    const nextAccountType = ["personal", "professional", "creator"].includes(accountType) ? accountType : "personal";
    if (serverAuthStatus === "authenticated") {
      try {
        const profileResult = await socialityRequest("/api/profile", { method: "PATCH", body: { accountType: nextAccountType, isPrivate: isPrivate === true, onboardingCompleted: true } });
        if (profileResult.user) updateCurrentProfile(mapServerUser(profileResult.user));
      } catch (error) {
        notify(error?.message || "Impossible d'enregistrer le type de compte et la confidentialité. Réessaie avant de terminer la configuration.");
        return;
      }
    }
    setAlgoInterests(selectedInterests);
    setAlgoUsageStyle(nextStyle);
    setAlgoOnboardingComplete(true);
    setInterestScores(nextScores);
    setAlgoPersonalization(selectedInterests.length > 0);
    setShowAlgoFirstRun(false);
    setAlgoFirstRunReplayOnly(false);
    try {
      const prefix = serverUserId ? `sociality:first-run:v1:${serverUserId}` : "sociality:first-run:v1:device";
      window.localStorage.setItem(`${prefix}:intro`, "1");
      window.localStorage.setItem(`${prefix}:complete`, "1");
      window.localStorage.setItem("sociality:first-run:v1:device:intro", "1");
      if (!serverUserId) window.localStorage.setItem("sociality:first-run:v1:device:complete", "1");
    } catch {}
    setAppearanceSyncTick((value) => value + 1);
    if (serverAuthStatus === "authenticated" && serverUserId) {
      try {
        await socialityRequest("/api/algo/preferences", {
          method: "PATCH",
          body: { preferences: { interestScores: nextScores, mutedCategories, personalizationEnabled: selectedInterests.length > 0, chronological: selectedInterests.length === 0 } },
        });
      } catch (error) {
        console.warn("SOCIALITY_FIRST_RUN_ALGO_PREFERENCES_SAVE_FAILED", { status: error?.status || "network" });
        notify("Tes choix sont gardés sur cet appareil. La synchronisation serveur sera réessayée.");
      }
      notify("Bienvenue dans SOCIALITY. Ton univers est prêt.");
    } else {
      notify("Tes préférences sont enregistrées sur cet appareil. Connecte-toi pour les synchroniser sur ton compte.");
    }
  };

  useEffect(() => {
    if (!hydrated) return;
    try {
      const cleanMedia = (value) => typeof value === "string" && value.startsWith("blob:") ? "" : value;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanLocalSnapshot({
        notes, saved, interestScores, mutedCategories, hiddenPosts, creatorAffinity,
        algoMessages, algoCollections, algoPersonalization, algoChronological, algoFaceEnabled,
        algoFaceMotion, algoFacePreset, themePreference, ledColor, ledIntensity, ledEnabled,
        wallpaperStyle, wallpaperPromptSeen, wallpaperMediaKey, wallpaperServerMediaId, wallpaperMediaType,
        wallpaperScope, wallpaperTargetPage, wallpaperAdjustments, wallpaperPattern,
        wallpaperColorA, wallpaperColorB, wallpaperTone, wallpaperDetectedTone, accentColor,
        appearancePalette, appearancePaletteEnabled, navGlassOpacity, navGlassBlur, uiDensity, fontStyle, fontFamily, fontScale, buttonRadius, cardRadius, pageBackgrounds, profileAppearance, pinnedChats, archivedChats,
        temporaryMessages, drafts, scheduledPosts, savedVideoProjects, storyArchive, highlights,
        watchHistory, blockedUsers, restrictedUsers, privacySettings, notificationSettings,
        closeFriends, profileLink, profileBanner, profileBannerMediaKey, contactNicknames,
        feedMode, recommendationIntensity, recommendationFrequency, sponsoredPreferences,
        interestProfiles, activeInterestProfile, algoInterests, algoUsageStyle, algoOnboardingComplete, savedThemes, ftIdentity, ftConnections,
        wellbeingSettings, ftAccountEmail, ftEmailStatus,
      })));
    } catch (error) {
      console.warn("SOCIALITY : stockage local saturé ou indisponible.", error);
    }
  }, [hydrated, notes, saved, interestScores, mutedCategories, hiddenPosts, creatorAffinity, algoMessages, algoCollections, algoPersonalization, algoChronological, algoFaceEnabled, algoFaceMotion, algoFacePreset, themePreference, ledColor, ledIntensity, ledEnabled, wallpaperStyle, wallpaperPromptSeen, wallpaperMediaKey, wallpaperServerMediaId, wallpaperMediaType, wallpaperScope, wallpaperTargetPage, wallpaperAdjustments, wallpaperPattern, wallpaperColorA, wallpaperColorB, wallpaperTone, wallpaperDetectedTone, accentColor, appearancePalette, appearancePaletteEnabled, navGlassOpacity, navGlassBlur, uiDensity, fontStyle, fontFamily, fontScale, buttonRadius, cardRadius, pinnedChats, archivedChats, temporaryMessages, drafts, scheduledPosts, savedVideoProjects, storyArchive, highlights, watchHistory, blockedUsers, restrictedUsers, privacySettings, notificationSettings, closeFriends, profileLink, profileBanner, profileBannerMediaKey, contactNicknames, feedMode, recommendationIntensity, recommendationFrequency, sponsoredPreferences, interestProfiles, activeInterestProfile, algoInterests, algoUsageStyle, algoOnboardingComplete, savedThemes, ftIdentity, ftConnections, wellbeingSettings, ftAccountEmail, ftEmailStatus, pageBackgrounds, profileAppearance]);

  useEffect(() => {
    if (!hydrated || serverAuthStatus !== "authenticated" || !appearanceSyncRef.current.ready) return undefined;
    const preferences = buildAppearancePreferences();
    const serialized = JSON.stringify(preferences);
    if (serialized === appearanceSyncRef.current.lastSynced) return undefined;
    if (appearanceSyncRef.current.timer) window.clearTimeout(appearanceSyncRef.current.timer);
    appearanceSyncRef.current.timer = window.setTimeout(async () => {
      setAppearanceSyncStatus("syncing");
      try {
        const result = await socialityRequest("/api/preferences", {
          method: "PUT",
          body: { revision: appearanceSyncRef.current.revision, preferences },
        });
        appearanceSyncRef.current.revision = Number(result.revision || appearanceSyncRef.current.revision + 1);
        appearanceSyncRef.current.lastSynced = JSON.stringify(result.preferences || preferences);
        setAppearanceSyncStatus("synced");
      } catch (error) {
        if (error?.status === 409) {
          try {
            const latest = error.payload?.preferences ? error.payload : await socialityRequest("/api/preferences", { method: "GET" });
            appearanceSyncRef.current.revision = Number(latest.revision || 1);
            appearanceSyncRef.current.lastSynced = JSON.stringify(latest.preferences || {});
            applyAppearancePreferences(latest.preferences || {});
            setAppearanceSyncStatus("conflict");
            notify("Une version plus récente a été trouvée sur un autre appareil. Elle a été rechargée pour éviter d'écraser tes réglages.");
          } catch {
            setAppearanceSyncStatus("conflict");
          }
        } else {
          setAppearanceSyncStatus("offline");
          console.warn("SOCIALITY_APPEARANCE_SYNC_FAILED", error?.status || "network");
        }
      }
    }, 900);
    return () => {
      if (appearanceSyncRef.current.timer) window.clearTimeout(appearanceSyncRef.current.timer);
    };
  }, [hydrated, serverAuthStatus, appearanceSyncTick, themePreference, wallpaperTone, wallpaperStyle, wallpaperServerMediaId, wallpaperMediaType, wallpaperScope, wallpaperTargetPage, wallpaperAdjustments, wallpaperPattern, wallpaperColorA, wallpaperColorB, wallpaperDetectedTone, ledColor, ledIntensity, ledEnabled, accentColor, appearancePalette, appearancePaletteEnabled, navGlassOpacity, navGlassBlur, uiDensity, fontStyle, fontFamily, fontScale, buttonRadius, cardRadius, pageBackgrounds, profileAppearance, algoInterests, algoUsageStyle, algoOnboardingComplete, savedThemes]);

  useEffect(() => {
    const retryWhenOnline = () => setAppearanceSyncTick((value) => value + 1);
    window.addEventListener("online", retryWhenOnline);
    return () => window.removeEventListener("online", retryWhenOnline);
  }, []);

  useEffect(() => {
    const mediaKey = videoStudioMedia?.mediaKey;
    if (!hydrated || !mediaKey) return;
    const timer = window.setTimeout(() => {
      const project = {
        id: `video-autosave-${mediaKey}`, name: videoStudioProjectName.trim() || "Mon montage",
        videoMediaKey: mediaKey, videoName: videoStudioMedia.name, videoType: videoStudioMedia.type, videoSize: videoStudioMedia.size,
        audioMediaKey: videoStudioAudio?.mediaKey || "", audioName: videoStudioAudio?.name || "", audioType: videoStudioAudio?.type || "",
        format: videoStudioFormat, caption: videoStudioCaption, category: videoStudioCategory, audience: videoStudioAudience,
        filter: videoStudioFilter, music: videoStudioMusic, speed: videoStudioSpeed, muted: videoStudioMuted,
        comments: videoStudioComments, duration: videoStudioDuration, trimStart: videoStudioTrimStart, trimEnd: videoStudioTrimEnd,
        title: videoStudioTitle, titleColor: videoStudioTextColor, textStart: videoStudioTextStart, textEnd: videoStudioTextEnd,
        keyframes: videoStudioKeyframes, updatedAt: Date.now(),
      };
      setSavedVideoProjects(current => [project, ...current.filter(item => item.id !== project.id)].slice(0, 30));
    }, 850);
    return () => window.clearTimeout(timer);
  }, [hydrated, videoStudioMedia?.mediaKey, videoStudioMedia?.name, videoStudioMedia?.type, videoStudioMedia?.size, videoStudioAudio?.mediaKey, videoStudioAudio?.name, videoStudioAudio?.type, videoStudioFormat, videoStudioProjectName, videoStudioCaption, videoStudioCategory, videoStudioAudience, videoStudioFilter, videoStudioMusic, videoStudioSpeed, videoStudioMuted, videoStudioComments, videoStudioDuration, videoStudioTrimStart, videoStudioTrimEnd, videoStudioTitle, videoStudioTextColor, videoStudioTextStart, videoStudioTextEnd, videoStudioKeyframes]);

  useEffect(() => {
    if (hydrated && !wallpaperPromptSeen) {
      setModal("wallpaper-welcome");
      setWallpaperPromptSeen(true);
    }
  }, [hydrated, wallpaperPromptSeen]);

  useEffect(() => () => {
    if (wallpaperMediaUrl && wallpaperMediaUrl.startsWith("blob:")) URL.revokeObjectURL(wallpaperMediaUrl);
  }, [wallpaperMediaUrl]);

  useEffect(() => {
    if (cameraPreviewRef.current && cameraStream) {
      cameraPreviewRef.current.srcObject = cameraStream;
      cameraPreviewRef.current.play?.().catch(() => {});
    }
  }, [cameraStream, page]);

  useEffect(() => {
    if (!isVideoRecording) return undefined;
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - recordingStartedAtRef.current) / 1000);
      setRecordingSeconds(elapsed);
      if (elapsed >= 180 && mediaRecorderRef.current?.state !== "inactive") {
        mediaRecorderRef.current.stop();
        setIsVideoRecording(false);
        notify("Durée maximale de cette capture locale atteinte : 3 minutes.");
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [isVideoRecording]);

  useEffect(() => {
    return () => cameraStream?.getTracks?.().forEach((track) => track.stop());
  }, [cameraStream]);

  useEffect(() => {
    if (page === "Messages") messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chatMessages, activeChat, page, mobileChatOpen]);

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const phoneMedia = window.matchMedia("(max-width: 767px)");
    const updateVisualViewport = () => {
      const viewport = window.visualViewport;
      const height = viewport?.height || window.innerHeight || document.documentElement.clientHeight;
      const top = viewport?.offsetTop || 0;
      root.style.setProperty("--sociality-chat-viewport-height", `${Math.max(1, Math.round(height))}px`);
      root.style.setProperty("--sociality-chat-viewport-top", `${Math.max(0, Math.round(top))}px`);
    };
    const syncChatPresentation = () => {
      const isPhoneConversation = page === "Messages" && mobileChatOpen && phoneMedia.matches;
      body.classList.toggle("sociality-mobile-chat-open", isPhoneConversation);
      if (isPhoneConversation) updateVisualViewport();
      else {
        root.style.removeProperty("--sociality-chat-viewport-height");
        root.style.removeProperty("--sociality-chat-viewport-top");
      }
    };

    syncChatPresentation();
    window.visualViewport?.addEventListener("resize", updateVisualViewport);
    window.visualViewport?.addEventListener("scroll", updateVisualViewport);
    window.addEventListener("resize", syncChatPresentation);
    window.addEventListener("orientationchange", syncChatPresentation);
    phoneMedia.addEventListener?.("change", syncChatPresentation);
    return () => {
      body.classList.remove("sociality-mobile-chat-open");
      root.style.removeProperty("--sociality-chat-viewport-height");
      root.style.removeProperty("--sociality-chat-viewport-top");
      window.visualViewport?.removeEventListener("resize", updateVisualViewport);
      window.visualViewport?.removeEventListener("scroll", updateVisualViewport);
      window.removeEventListener("resize", syncChatPresentation);
      window.removeEventListener("orientationchange", syncChatPresentation);
      phoneMedia.removeEventListener?.("change", syncChatPresentation);
    };
  }, [page, mobileChatOpen]);
  const publishScheduledItemToServer = async (item) => {
    if (item.poll) throw new Error("Les sondages programmés ne sont pas encore pris en charge côté serveur. Le brouillon reste en attente.");
    const mediaItems = await restoreLocalMediaList(item.mediaItems || [], "url");
    if ((item.mediaItems || []).some((media) => media.mediaKey && !mediaItems.find((restored) => restored.mediaKey === media.mediaKey)?.url)) {
      throw new Error("Un média programmé est absent du stockage local. Réimporte-le depuis Brouillons.");
    }
    const visibility = ({ Public: "public", Abonnés: "followers", "Amis proches": "close_friends", Privé: "private" })[item.audience] || "public";
    const content = String(item.text || "").trim();
    let result;
    let preparedMedia = null;
    let completeStarted = false;
    try {
      if (mediaItems.length) {
        const uploadFiles = [];
        for (let index = 0; index < mediaItems.length; index += 1) {
          const media = mediaItems[index];
          if (!media.url) throw new Error(`Le média ${index + 1} n'est plus disponible. Réimporte-le.`);
          const response = await fetch(media.url);
          if (!response.ok) throw new Error(`Impossible de relire le média ${media.name || index + 1} (${response.status}).`);
          const blob = await response.blob();
          let file = new File([blob], media.name || `sociality-schedule-${index + 1}`, { type: media.type || blob.type || "application/octet-stream" });
          // Images alone may be optimized. Video files are passed through without recompression,
          // preserving the source dimensions, HDR metadata and original stream.
          if (file.type.startsWith("image/")) file = await optimizeSocialityImageUpload(file);
          uploadFiles.push(file);
        }
        preparedMedia = await socialityRequest("/api/posts/media-upload", {
          method: "POST",
          body: { action: "prepare", files: uploadFiles.map((file, index) => ({ fileName: file.name || mediaItems[index]?.name || `sociality-media-${index + 1}`, mimeType: file.type || mediaItems[index]?.type, sizeBytes: Number(file.size || 0) })) },
        });
        if (!preparedMedia?.ok || !Array.isArray(preparedMedia.items) || preparedMedia.items.length !== uploadFiles.length) throw new Error("Le serveur n'a pas préparé le transfert sécurisé des médias programmés.");
        for (let index = 0; index < uploadFiles.length; index += 1) {
          const signed = preparedMedia.items[index];
          if (!signed?.uploadUrl || !signed?.ticket || !signed?.uploadHeaders) throw new Error(`Signature de transfert absente pour le média ${index + 1}.`);
          await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("PUT", signed.uploadUrl, true);
            Object.entries(signed.uploadHeaders).forEach(([name, value]) => xhr.setRequestHeader(name, value));
            xhr.timeout = 480000;
            xhr.addEventListener("load", () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Échec du transfert du média ${index + 1} (HTTP ${xhr.status}).`)));
            xhr.addEventListener("error", () => reject(new Error("Le navigateur ne peut pas joindre le stockage des médias.")));
            xhr.addEventListener("timeout", () => reject(new Error(`Le transfert du média ${index + 1} a expiré.`)));
            xhr.send(uploadFiles[index]);
          });
        }
        completeStarted = true;
        result = await socialityRequest("/api/posts/media-upload", {
          method: "POST",
          body: { action: "complete", postId: preparedMedia.postId, replaceMedia: false, tickets: preparedMedia.items.map((entry) => entry.ticket), content, visibility, category: item.category || "Tout", hashtags: Array.isArray(item.tags) ? item.tags : [], mentions: Array.isArray(item.mentions) ? item.mentions : [], location: String(item.location || "") },
        });
      } else {
        const form = new FormData();
        form.set("content", content); form.set("visibility", visibility); form.set("category", item.category || "Tout");
        form.set("hashtags", Array.isArray(item.tags) ? item.tags.join(", ") : String(item.tags || ""));
        form.set("mentions", Array.isArray(item.mentions) ? item.mentions.join(", ") : String(item.mentions || ""));
        form.set("location", String(item.location || ""));
        result = await socialityRequest("/api/posts", { method: "POST", body: form });
      }
      const row = result?.post;
      if (!row?.id) throw new Error("Le serveur n'a pas confirmé l'enregistrement de la publication programmée.");
      return mapServerPost({ ...row, username: profile.username, display_name: profile.name, avatar_url: profile.avatar }, serverUserId);
    } catch (error) {
      if (preparedMedia?.items?.length && !completeStarted) {
        await socialityRequest("/api/posts/media-upload", { method: "POST", body: { action: "abort", tickets: preparedMedia.items.map((entry) => entry.ticket) } }).catch(() => {});
      }
      throw error;
    }
  };

  useEffect(() => {
    const publishDuePosts = async () => {
      if (serverAuthStatus !== "authenticated" || !serverUserId) return;
      const now = Date.now();
      const due = scheduledPosts.filter((item) => {
        const dueAt = new Date(item.scheduledAt).getTime();
        const ownerMatches = Boolean(item.ownerId) && String(item.ownerId) === String(serverUserId);
        const retryAllowed = !item.lastAttemptAt || now - Number(item.lastAttemptAt) > 60_000;
        return Number.isFinite(dueAt) && dueAt <= now && ownerMatches && retryAllowed && !scheduledProcessingRef.current.has(item.id);
      });
      if (!due.length) return;
      due.forEach((item) => scheduledProcessingRef.current.add(item.id));
      const published = []; const succeededIds = new Set(); const failures = [];
      try {
        for (const item of due) {
          try { published.push(await publishScheduledItemToServer(item)); succeededIds.add(item.id); }
          catch (error) {
            failures.push({ id: item.id, message: error?.message || "Erreur de publication inconnue" });
            console.warn("SOCIALITY_SCHEDULED_POST_PUBLISH_FAILED", { id: item.id, status: error?.status || 0, code: error?.code || error?.payload?.code || "UNKNOWN" });
          }
        }
        if (published.length) setPosts((current) => [...published, ...current.filter((item) => !published.some((entry) => String(entry.id) === String(item.id)))].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
        if (succeededIds.size) setScheduledPosts((current) => current.filter((item) => !succeededIds.has(item.id)));
        if (failures.length) {
          const messagesById = new Map(failures.map((failure) => [failure.id, failure.message]));
          setScheduledPosts((current) => current.map((item) => messagesById.has(item.id) ? { ...item, lastAttemptAt: Date.now(), lastError: messagesById.get(item.id) } : item));
          setToast(`${published.length} publication(s) envoyée(s) au serveur. ${failures.length} programmation(s) conservée(s) : ${failures[0].message}`);
        } else if (published.length) {
          setToast(`${published.length} publication(s) programmée(s) publiée(s) sur SOCIALITY.`);
          void refreshServerFeed({ silent: true });
        }
      } finally { due.forEach((item) => scheduledProcessingRef.current.delete(item.id)); }
    };
    void publishDuePosts();
    const timer = window.setInterval(() => void publishDuePosts(), 15000);
    return () => window.clearInterval(timer);
  }, [scheduledPosts, profile, serverAuthStatus, serverUserId]);


  useEffect(() => {
    if (!showAlgoInfo) return undefined;
    if (algoAccountRef.current && algoAccountRef.current !== serverUserId) {
      setAlgoThreadId("");
      setAlgoQwenConsent(false);
      setAlgoMessages([{ id: `algo-welcome-${Date.now()}`, role: "assistant", text: "Salut ! Je suis ALGO, l'assistant conversationnel de SOCIALITY. On peut discuter naturellement, parler de tes idées ou je peux t'aider à utiliser la plateforme. Je garde le fil de notre échange et je m'appuie sur des connaissances vérifiées." }]);
      setAlgoFeedback({});
    }
    algoAccountRef.current = serverUserId || "";
    if (serverAuthStatus !== "authenticated" || !serverUserId) {
      setAlgoCloudStatus("local");
      setAlgoProviderStatus(null);
      setAlgoQwenConsent(false);
      setAlgoPrefsReady(false);
      return undefined;
    }

    let cancelled = false;
    setAlgoCloudStatus("loading");
    setAlgoPrefsReady(false);
    const welcome = { id: `algo-welcome-${Date.now()}`, role: "assistant", text: "Salut ! Je suis ALGO, l'assistant conversationnel de SOCIALITY. On peut discuter naturellement, parler de tes idées, retrouver des connaissances vérifiées ou utiliser les fonctions disponibles de la plateforme. Je garde le fil de notre échange et je préfère te demander une précision plutôt que d'inventer." };

    Promise.all([
      socialityRequest("/api/algo/chat", { method: "GET" }),
      socialityRequest("/api/algo/preferences", { method: "GET" }),
      socialityRequest("/api/algo/status", { method: "GET" }).catch(() => null),
    ]).then(([history, preferenceResult, providerStatus]) => {
      if (cancelled) return;
      setAlgoThreadId(history.threadId || "");
      setAlgoProviderStatus(providerStatus);
      const messages = Array.isArray(history.messages) ? history.messages : [];
      setAlgoMessages(messages.length ? messages : [welcome]);
      const preferences = preferenceResult.preferences && typeof preferenceResult.preferences === "object" ? preferenceResult.preferences : {};
      if (preferences.interestScores && typeof preferences.interestScores === "object") setInterestScores((current) => ({ ...current, ...preferences.interestScores }));
      if (preferences.mutedCategories && typeof preferences.mutedCategories === "object") setMutedCategories((current) => ({ ...current, ...preferences.mutedCategories }));
      if (typeof preferences.personalizationEnabled === "boolean") setAlgoPersonalization(preferences.personalizationEnabled);
      if (typeof preferences.chronological === "boolean") setAlgoChronological(preferences.chronological);
      if (["friendly", "professional", "playful", "calm"].includes(preferences.personality)) setAlgoPersonality(preferences.personality);
      if (["concise", "balanced", "detailed"].includes(preferences.responseLength)) setAlgoResponseLength(preferences.responseLength);
      algoPrefsSyncRef.current.lastSynced = JSON.stringify({
        interestScores: preferences.interestScores || {},
        mutedCategories: preferences.mutedCategories || {},
        personalizationEnabled: preferences.personalizationEnabled !== false,
        chronological: preferences.chronological === true,
        personality: ["friendly", "professional", "playful", "calm"].includes(preferences.personality) ? preferences.personality : "friendly",
        responseLength: ["concise", "balanced", "detailed"].includes(preferences.responseLength) ? preferences.responseLength : "balanced",
        qwenProviderEnabled: preferences.qwenProviderEnabled === true,
      });
      setAlgoQwenConsent(preferences.qwenProviderEnabled === true);
      setAlgoCloudStatus("synced");
      setAlgoPrefsReady(true);
    }).catch((error) => {
      if (cancelled) return;
      setAlgoCloudStatus("local");
      setAlgoPrefsReady(false);
      console.warn("ALGO_CLOUD_SYNC_UNAVAILABLE", { status: error?.status || "network" });
    });

    return () => { cancelled = true; };
  }, [showAlgoInfo, serverAuthStatus, serverUserId]);

  useEffect(() => {
    if (!showAlgoInfo || serverAuthStatus !== "authenticated" || !serverUserId || !algoPrefsReady) return undefined;
    const preferences = {
      interestScores,
      mutedCategories,
      personalizationEnabled: algoPersonalization,
      chronological: algoChronological,
      personality: algoPersonality,
      responseLength: algoResponseLength,
      qwenProviderEnabled: algoQwenConsent,
    };
    const serialized = JSON.stringify(preferences);
    if (serialized === algoPrefsSyncRef.current.lastSynced) return undefined;
    if (algoPrefsSyncRef.current.timer) window.clearTimeout(algoPrefsSyncRef.current.timer);
    algoPrefsSyncRef.current.timer = window.setTimeout(async () => {
      try {
        const result = await socialityRequest("/api/algo/preferences", { method: "PATCH", body: { preferences } });
        algoPrefsSyncRef.current.lastSynced = JSON.stringify(result.preferences || preferences);
        setAlgoCloudStatus("synced");
      } catch (error) {
        setAlgoCloudStatus("local");
        console.warn("ALGO_PREFERENCES_SYNC_FAILED", { status: error?.status || "network" });
      }
    }, 650);
    return () => {
      if (algoPrefsSyncRef.current.timer) window.clearTimeout(algoPrefsSyncRef.current.timer);
    };
  }, [showAlgoInfo, serverAuthStatus, serverUserId, algoPrefsReady, interestScores, mutedCategories, algoPersonalization, algoChronological, algoPersonality, algoResponseLength, algoQwenConsent]);

  useEffect(() => {
    if (showAlgoInfo) algoEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [algoMessages, algoIsTyping, showAlgoInfo]);
  useEffect(() => {
    if (!hydrated) return;
    const now = Date.now();
    const expired = stories.filter((story) => story.createdAt && now - story.createdAt >= 24 * 60 * 60 * 1000 && !story.archivedAt);
    if (expired.length) {
      setStoryArchive((archive) => [...expired.map((story) => ({ ...story, archivedAt: now })), ...archive]);
      setStories((current) => current.filter((story) => !expired.some((item) => item.id === story.id)));
    }
  }, [hydrated, stories]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setChatMessages((current) => Object.fromEntries(Object.entries(current).map(([id, list]) => [id, list.filter((message) => !message.expiresAt || message.expiresAt > now)])));
      setStories((current) => current.filter((story) => !story.createdAt || now - story.createdAt < 24 * 60 * 60 * 1000));
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  const notify = (message) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2400);
  };

  const loadIdentityAdminUsers = async (query = "") => {
    setIdentityAdminLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const result = await socialityRequest(`/api/admin/identity${params.size ? `?${params.toString()}` : ""}`, { method: "GET" });
      setIdentityAdminPermissions(result.permissions || { canManage: false, canGrantReserved: false });
      setIdentityAdminUsers(Array.isArray(result.users) ? result.users : []);
      return result;
    } catch (error) {
      notify(error?.message || "Le centre d'identité n'a pas pu charger les comptes.");
      return null;
    } finally {
      setIdentityAdminLoading(false);
    }
  };

  const selectIdentityAdminUser = (user) => {
    setIdentityAdminSelected(user);
    setIdentityAdminDraft({
      accountType: user.accountType || "personal",
      subscriptionTier: user.subscriptionTier || "free",
      verificationStatus: user.verificationStatus || "none",
      badges: Array.isArray(user.identityBadges) ? user.identityBadges.filter((key) => IDENTITY_BADGES.some((badge) => badge.key === key && badge.key !== "verified")) : [],
    });
  };

  const saveIdentityAdminUser = async () => {
    if (!identityAdminSelected || !identityAdminPermissions.canManage || identityAdminSaving) return;
    setIdentityAdminSaving(true);
    try {
      const result = await socialityRequest("/api/admin/identity", {
        method: "POST",
        body: { username: identityAdminSelected.username, ...identityAdminDraft },
      });
      const updated = result.user;
      setIdentityAdminSelected(updated);
      setIdentityAdminUsers((current) => current.map((item) => item.id === updated.id ? updated : item));
      setIdentityAdminDraft({
        accountType: updated.accountType || "personal",
        subscriptionTier: updated.subscriptionTier || "free",
        verificationStatus: updated.verificationStatus || "none",
        badges: Array.isArray(updated.identityBadges) ? updated.identityBadges.filter((key) => key !== "verified") : [],
      });
      notify(`Identité de @${updated.username} enregistrée sur SOCIALITY.`);
    } catch (error) {
      notify(error?.message || "La mise à jour d'identité a échoué.");
    } finally {
      setIdentityAdminSaving(false);
    }
  };

  const loadAdminOverview = async ({ probeStorage = false } = {}) => {
    setAdminOverviewLoading(true);
    setAdminOverviewError("");
    try {
      const result = await socialityRequest(`/api/admin/overview${probeStorage ? "?probe=1" : ""}`, { method: "GET" });
      setAdminOverview(result);
      return result;
    } catch (error) {
      setAdminOverviewError(error?.message || "Le tableau de bord ne peut pas charger les statistiques serveur.");
      return null;
    } finally {
      setAdminOverviewLoading(false);
    }
  };

  const openSocialityInstall = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('sociality:pwa-install'));
  };

  const submitBetaFeedback = async (event) => {
    event.preventDefault();
    if (betaSubmitting) return;
    if (serverAuthStatus !== 'authenticated') return notify('Connecte-toi pour envoyer un retour BETA.');
    const message = betaMessage.trim();
    if (message.length < 10 || message.length > 3000) return notify('Décris ton retour en 10 à 3 000 caractères.');
    setBetaSubmitting(true);
    setBetaSubmitted(false);
    try {
      await socialityRequest('/api/beta/feedback', {
        method: 'POST',
        body: { category: betaCategory, impact: betaImpact, message, pagePath: typeof window !== 'undefined' ? window.location.pathname : '' },
      });
      setBetaMessage('');
      setBetaSubmitted(true);
      notify('Merci ! Ton retour a été enregistré dans SOCIALITY BETA.');
    } catch (error) {
      notify(error?.message || 'Impossible d’enregistrer ton retour BETA.');
    } finally { setBetaSubmitting(false); }
  };

  const loadAdminBeta = async () => {
    setAdminBetaLoading(true);
    setAdminBetaError('');
    try {
      const result = await socialityRequest('/api/admin/beta', { method: 'GET' });
      setAdminBetaData(result);
      return result;
    } catch (error) {
      setAdminBetaError(error?.message || 'Les retours BETA ne peuvent pas être chargés.');
      return null;
    } finally { setAdminBetaLoading(false); }
  };

  const updateAdminBetaStatus = async (feedbackId, status) => {
    if (!feedbackId || !status || adminBetaUpdating) return;
    setAdminBetaUpdating(feedbackId);
    try {
      await socialityRequest('/api/admin/beta', { method: 'POST', body: { feedbackId, status } });
      await loadAdminBeta();
      notify('Statut du retour BETA mis à jour et journalisé.');
    } catch (error) {
      notify(error?.message || 'La mise à jour du retour a échoué.');
    } finally { setAdminBetaUpdating(''); }
  };

  const loadAdminVideo = async () => {
    setAdminVideoLoading(true);
    setAdminVideoError("");
    try {
      const result = await socialityRequest("/api/admin/video", { method: "GET" });
      setAdminVideoData(result);
      setAdminVideoSettingsDraft({ enabled: result.settings?.enabled !== false, premiumEnabled: result.settings?.premiumEnabled !== false, maxOutputHeight: Number(result.settings?.maxOutputHeight || 2160), segmentSeconds: Number(result.settings?.segmentSeconds || 6), maxAttempts: Number(result.settings?.maxAttempts || 3) });
      return result;
    } catch (error) {
      setAdminVideoError(error?.message || "Le centre de contrôle vidéo n'a pas pu charger les données serveur.");
      return null;
    } finally { setAdminVideoLoading(false); }
  };

  const loadAdminModeration = async () => {
    setAdminModerationLoading(true);
    setAdminModerationError("");
    try {
      const result = await socialityRequest("/api/admin/moderation", { method: "GET" });
      setAdminModerationData(result);
      return result;
    } catch (error) {
      setAdminModerationError(error?.message || "Le centre de modération n'a pas pu charger les données serveur.");
      return null;
    } finally { setAdminModerationLoading(false); }
  };

  const runAdminModerationAction = async (action, report = null, targetUserId = "", targetPostId = "") => {
    const actionKey = `${action}:${report?.id || targetUserId || targetPostId || "item"}`;
    if (adminModerationActionBusy) return;
    let body = { action, reportId: report?.id || undefined, targetUserId: targetUserId || report?.targetOwnerId || undefined, postId: targetPostId || undefined };
    if (action === "suspend_user" || action === "ban_user") {
      const suggested = action === "ban_user" ? "Violation grave des règles de SOCIALITY." : "Violation des règles de SOCIALITY.";
      const reason = String(window.prompt("Motif administratif de la sanction :", suggested) || "").trim();
      if (reason.length < 5) return notify("Un motif de sanction de cinq caractères minimum est obligatoire.");
      body.reason = reason;
      if (action === "suspend_user") {
        const hours = Number(window.prompt("Durée de suspension en heures (1 à 720).", "24"));
        if (!Number.isInteger(hours) || hours < 1 || hours > 720) return notify("La durée doit être comprise entre 1 et 720 heures.");
        body.durationHours = hours;
      } else if (!window.confirm("Confirmer le bannissement définitif de ce compte ? L'accès sera immédiatement coupé.")) return;
    } else if (action === "restore_user") {
      if (!window.confirm("Réactiver ce compte et lever ses sanctions actives ?")) return;
    } else if (action === "remove_content" || action === "remove_post") {
      if (!window.confirm("Retirer cette publication des espaces visibles ? Le retrait sera journalisé et les traitements vidéo en cours seront annulés.")) return;
    }
    setAdminModerationActionBusy(actionKey);
    try {
      const result = await socialityRequest("/api/admin/moderation", { method: "POST", body });
      notify(action === "remove_content" ? "Contenu retiré et signalement traité." : action === "remove_post" ? "Publication retirée des flux SOCIALITY." : action === "dismiss_report" ? "Signalement écarté." : action === "resolve_report" ? "Signalement marqué comme traité." : action === "suspend_user" ? `Compte suspendu jusqu'au ${result.suspendedUntil ? new Date(result.suspendedUntil).toLocaleString("fr-FR") : "terme défini"}.` : action === "ban_user" ? "Compte banni et sessions révoquées." : "Compte réactivé.");
      await Promise.all([loadAdminModeration(), loadAdminOverview()]);
    } catch (error) {
      notify(error?.message || "L'action de modération n'a pas abouti.");
    } finally { setAdminModerationActionBusy(""); }
  };

  const loadCreatorVideoJobs = async () => {
    setCreatorVideoJobsLoading(true);
    setCreatorVideoJobsError("");
    try {
      const result = await socialityRequest("/api/video/jobs", { method: "GET" });
      setCreatorVideoJobs(Array.isArray(result.jobs) ? result.jobs : []);
      return result;
    } catch (error) {
      setCreatorVideoJobsError(error?.message || "Les traitements vidéo ne peuvent pas être chargés.");
      return null;
    } finally { setCreatorVideoJobsLoading(false); }
  };

  const retryCreatorVideoJob = async (job) => {
    try {
      await socialityRequest(`/api/video/jobs/${encodeURIComponent(job.id)}`, { method: "POST", body: { action: "retry" } });
      notify("La demande de traitement a été remise en file.");
      await loadCreatorVideoJobs();
    } catch (error) { notify(error?.message || "Impossible de relancer ce traitement."); }
  };

  const requestAlgoVideoEnhancement = async (post, mode = "standard") => {
    const media = (post?.mediaItems || []).find((item) => String(item.kind || item.mediaType || "").toLowerCase() === "video" || String(item.mimeType || item.type || "").toLowerCase().startsWith("video/"));
    if (!post?.serverBacked || !post?.own || !media?.id) {
      notify("ALGO peut traiter uniquement une vidéo publiée sur ton compte SOCIALITY.");
      return;
    }
    setOpenPostMenu(null);
    try {
      const result = await socialityRequest("/api/video/enhance", { method: "POST", body: { mediaId: media.id, mode } });
      const job = result.job || {};
      notify(result.alreadyCompleted
        ? `Cette vidéo possède déjà une version ${mode === "premium" ? "ALGO Pro" : "Standard"}.`
        : result.alreadyQueued
          ? "Cette vidéo est déjà dans la file ALGO."
          : `ALGO ${mode === "premium" ? "Pro" : "Standard"} a ajouté la vidéo à la file de traitement.`);
      if (job.id) void loadCreatorVideoJobs();
      void refreshServerFeed();
    } catch (error) {
      notify(error?.message || "ALGO n'a pas pu ajouter cette vidéo au traitement.");
    }
  };

  const runAdminVideoAction = async (action, jobId = "", settings = null) => {
    const key = `${action}:${jobId || "settings"}`;
    setAdminVideoActionBusy(key);
    try {
      const result = await socialityRequest("/api/admin/video", { method: "POST", body: { action, jobId, settings } });
      if (action === "retry") notify("Traitement vidéo remis en file.");
      else if (action === "cancel") notify("Annulation du traitement demandée.");
      else if (action === "enqueue_pending") notify(`${Number(result.queued || 0)} ancienne(s) vidéo(s) ajoutée(s) à la file.`);
      else if (action === "reprocess") notify("La vidéo a été ajoutée à la file de ré-encodage HD.");
      else notify("Configuration vidéo enregistrée.");
      await loadAdminVideo();
    } catch (error) {
      notify(error?.message || "La commande administrative n'a pas abouti.");
    } finally { setAdminVideoActionBusy(""); }
  };

  useEffect(() => {
    if (page !== "Administration" || !adminEnabled || serverAuthStatus !== "authenticated") return;
    void loadIdentityAdminUsers("");
    void loadAdminOverview();
  }, [page, adminEnabled, serverAuthStatus]);

  useEffect(() => {
    if (page !== "Administration" || adminSection !== "video" || !adminEnabled || serverAuthStatus !== "authenticated") return;
    void loadAdminVideo();
    const timer = window.setInterval(() => void loadAdminVideo(), 10000);
    return () => window.clearInterval(timer);
  }, [page, adminSection, adminEnabled, serverAuthStatus]);

  useEffect(() => {
    if (page !== 'Administration' || adminSection !== 'beta' || !adminEnabled || serverAuthStatus !== 'authenticated') return;
    void loadAdminBeta();
    const timer = window.setInterval(() => void loadAdminBeta(), 20000);
    return () => window.clearInterval(timer);
  }, [page, adminSection, adminEnabled, serverAuthStatus]);

  useEffect(() => {
    if (page !== "Administration" || adminSection !== "moderation" || !adminEnabled || serverAuthStatus !== "authenticated") return;
    void loadAdminModeration();
    const timer = window.setInterval(() => void loadAdminModeration(), 15000);
    return () => window.clearInterval(timer);
  }, [page, adminSection, adminEnabled, serverAuthStatus]);

  useEffect(() => {
    if (page !== "Sécurité" || serverAuthStatus !== "authenticated") return;
    void loadFollowRequests();
  }, [page, serverAuthStatus]);

  useEffect(() => {
    if (page !== "Creator Space" || serverAuthStatus !== "authenticated") return;
    void loadCreatorVideoJobs();
    const timer = window.setInterval(() => void loadCreatorVideoJobs(), 10000);
    return () => window.clearInterval(timer);
  }, [page, serverAuthStatus]);

  const chooseWallpaper = (requestedStyle) => {
    const style = ["crown", "night"].includes(requestedStyle) ? "fond-2" : requestedStyle;
    if (!["city", "minimal", "night", "blue-depth", "golden-hour", ...Array.from({ length: 9 }, (_, index) => `fond-${index + 1}`)].includes(style)) return;
    setWallpaperStyle(style);
    setWallpaperScope("global");
    setWallpaperMediaKey("");
    setWallpaperServerMediaId("");
    setWallpaperMediaType("");
    setWallpaperMediaUrl("");
    setWallpaperTone("auto");
    setWallpaperDetectedTone(["night", "blue-depth", "golden-hour", ...Array.from({ length: 9 }, (_, index) => `fond-${index + 1}`)].includes(style) ? "dark" : "light");
    setWallpaperPromptSeen(true);
    setModal("");
    const names = { city: "City", minimal: "Minimal", night: "City Night", "blue-depth": "Blue Depth", "golden-hour": "Golden Hour", ...Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`fond-${index + 1}`, `Fond ${index + 1}`])) };
    notify(`Le fond ${names[style]} est activé. Tu peux le changer à tout moment dans Personnalisation.`);
  };

  const saveCurrentTheme = () => {
    const name = themeNameDraft.trim() || `Thème ${savedThemes.length + 1}`;
    const theme = {
      id: `theme-${Date.now()}`,
      name,
      wallpaperTone,
      themePreference,
      wallpaperStyle,
      wallpaperPattern,
      wallpaperColorA,
      wallpaperColorB,
      wallpaperMediaKey,
      wallpaperServerMediaId,
      wallpaperMediaType,
      wallpaperScope,
      wallpaperTargetPage,
      wallpaperAdjustments: { ...wallpaperAdjustments },
      appearancePalette: { ...appearancePalette },
      appearancePaletteEnabled,
      fontFamily,
      fontScale,
      buttonRadius,
      wallpaperDetectedTone,
      ledColor,
      ledIntensity,
      ledEnabled,
      accentColor,
      navGlassOpacity,
      navGlassBlur,
      uiDensity,
      fontStyle,
      cardRadius,
      pageBackgrounds: { ...pageBackgrounds },
      profileAppearance: { ...profileAppearance },
      createdAt: Date.now(),
    };
    setSavedThemes((current) => [theme, ...current].slice(0, 30));
    notify(`« ${name} » a été ajouté à ta bibliothèque de thèmes.`);
  };

  const applySavedTheme = async (theme) => {
    setWallpaperTone(theme.wallpaperTone || "dark");
    setThemePreference("dark");
    setWallpaperStyle(["crown", "night"].includes(theme.wallpaperStyle) ? "fond-2" : (theme.wallpaperStyle || "fond-2"));
    setWallpaperPattern(theme.wallpaperPattern || "orbits");
    setWallpaperColorA(theme.wallpaperColorA || "#f1f4fa");
    setWallpaperColorB(theme.wallpaperColorB || "#cbd5e8");
    setWallpaperDetectedTone(theme.wallpaperDetectedTone || (theme.wallpaperTone === "light" ? "light" : "dark"));
    setWallpaperScope(theme.wallpaperScope === "section" ? "section" : "global");
    if (APPEARANCE_PAGE_OPTIONS.includes(theme.wallpaperTargetPage)) setWallpaperTargetPage(theme.wallpaperTargetPage);
    if (theme.wallpaperAdjustments) setWallpaperAdjustments({ ...DEFAULT_WALLPAPER_ADJUSTMENTS, ...theme.wallpaperAdjustments });
    if (theme.appearancePalette) setAppearancePalette({ ...DEFAULT_APPEARANCE_PALETTE, ...theme.appearancePalette });
    setAppearancePaletteEnabled(theme.appearancePaletteEnabled === true);
    if (["system", "manrope", "arial", "editorial", "mono"].includes(theme.fontFamily)) setFontFamily(theme.fontFamily);
    if (Number.isFinite(theme.fontScale)) setFontScale(Math.min(115, Math.max(90, theme.fontScale)));
    if (Number.isFinite(theme.buttonRadius)) setButtonRadius(Math.min(24, Math.max(0, theme.buttonRadius)));
    setLedColor(theme.ledColor || "#d7e4ff");
    setLedIntensity(theme.ledIntensity || "medium");
    setLedEnabled(theme.ledEnabled !== false);
    if (theme.accentColor) setAccentColor(theme.accentColor);
    if (Number.isFinite(theme.navGlassOpacity)) setNavGlassOpacity(Math.min(88, Math.max(38, theme.navGlassOpacity)));
    if (Number.isFinite(theme.navGlassBlur)) setNavGlassBlur(Math.min(40, Math.max(12, theme.navGlassBlur)));
    if (["compact", "comfortable", "spacious"].includes(theme.uiDensity)) setUiDensity(theme.uiDensity);
    if (["system", "rounded", "editorial"].includes(theme.fontStyle)) setFontStyle(theme.fontStyle);
    if (Number.isFinite(theme.cardRadius)) setCardRadius(Math.min(30, Math.max(14, theme.cardRadius)));
    if (theme.pageBackgrounds && typeof theme.pageBackgrounds === "object") {
      const validPageBackgrounds = Object.fromEntries(Object.entries(theme.pageBackgrounds).filter(([key, value]) => APPEARANCE_PAGE_OPTIONS.includes(key) && PAGE_BACKGROUND_PRESETS.some((preset) => preset.id === value)));
      setPageBackgrounds(validPageBackgrounds);
    }
    if (theme.profileAppearance && typeof theme.profileAppearance === "object") {
      const candidate = theme.profileAppearance;
      setProfileAppearance({
        layout: ["classic", "spotlight", "minimal"].includes(candidate.layout) ? candidate.layout : "classic",
        surface: ["soft", "glass", "graphite"].includes(candidate.surface) ? candidate.surface : "soft",
        accent: /^#[0-9a-f]{6}$/i.test(candidate.accent || "") ? candidate.accent : DEFAULT_PROFILE_APPEARANCE.accent,
        showBio: candidate.showBio !== false,
        showStats: candidate.showStats !== false,
        avatarCrop: sanitizeProfileCrop(candidate.avatarCrop),
            bannerCrop: sanitizeProfileCrop(candidate.bannerCrop),
      });
    }
    if (theme.wallpaperServerMediaId) {
      setWallpaperServerMediaId(theme.wallpaperServerMediaId);
      setWallpaperMediaKey("");
      setWallpaperMediaType("image");
      setWallpaperMediaUrl(`/api/preferences/media/${encodeURIComponent(theme.wallpaperServerMediaId)}`);
      setWallpaperStyle("custom");
    } else if (theme.wallpaperMediaKey) {
      try {
        const url = await restoreSocialityMedia(theme.wallpaperMediaKey);
        setWallpaperServerMediaId("");
        setWallpaperMediaKey(theme.wallpaperMediaKey);
        setWallpaperMediaType(theme.wallpaperMediaType || "image");
        setWallpaperMediaUrl(url);
        setWallpaperStyle("custom");
      } catch {
        setWallpaperMediaKey(""); setWallpaperMediaType(""); setWallpaperMediaUrl("");
        notify("Le fichier local de ce thème n'est plus disponible sur cet appareil. Le reste du thème a été appliqué.");
        return;
      }
    } else {
      setWallpaperServerMediaId(""); setWallpaperMediaKey(""); setWallpaperMediaType(""); setWallpaperMediaUrl("");
    }
    notify(`Thème « ${theme.name} » appliqué.`);
  };

  const applyThemePreset = (preset) => {
    setWallpaperStyle("design");
    setWallpaperScope("global");
    setWallpaperMediaKey(""); setWallpaperServerMediaId(""); setWallpaperMediaType(""); setWallpaperMediaUrl("");
    setWallpaperTone(preset.tone);
    setThemePreference("dark");
    setWallpaperDetectedTone(preset.tone);
    setWallpaperColorA(preset.a); setWallpaperColorB(preset.b);
    setWallpaperPattern(preset.pattern);
    setLedColor(preset.led);
    setLedIntensity("medium"); setLedEnabled(true);
    notify(`Ambiance « ${preset.name} » appliquée.`);
  };

  const saveFtEmail = () => {
    const email = ftEmailDraft.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return notify("Entre une adresse e-mail valide.");
    setFtAccountEmail(email);
    setFtEmailStatus("pending");
    notify("Adresse enregistrée localement. Elle devra être vérifiée par le service F&T ID.");
  };

  const explainPasswordChange = () => {
    setPasswordHelpOpen(true);
    notify("Le changement de mot de passe doit passer par le service sécurisé F&T ID.");
  };

  const applyDesignWallpaper = () => {
    const averageTone = (getHexLuminance(wallpaperColorA) + getHexLuminance(wallpaperColorB)) / 2;
    setWallpaperStyle("design");
    setWallpaperMediaKey("");
    setWallpaperMediaType("");
    setWallpaperMediaUrl("");
    setWallpaperTone("auto");
    setWallpaperDetectedTone(averageTone < 128 ? "dark" : "light");
    setWallpaperPromptSeen(true);
    setModal("");
    notify("Ton design SVG est appliqué. Les blocs s'adaptent à son contraste.");
  };

  const handleWallpaperUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const isImage = file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp";
    const isVideo = file.type === "video/mp4" || file.type === "video/webm";
    if (!isImage && !isVideo) { notify("Formats acceptés : JPG, PNG, WebP ou vidéo MP4/WebM locale."); return; }
    if (isImage && file.size > 3 * 1024 * 1024) { notify("Pour la synchronisation entre appareils, l'image doit faire 3 Mo maximum."); return; }
    if (isVideo && file.size > 25 * 1024 * 1024) { notify("La vidéo de fond doit faire 25 Mo maximum."); return; }
    try {
      const detectedTone = await inspectWallpaperFile(file);
      if (isImage) {
        if (serverAuthStatus !== "authenticated") {
          notify("Connecte-toi à ton compte SOCIALITY pour synchroniser un fond d'écran entre appareils.");
          return;
        }
        const form = new FormData();
        form.append("file", file, file.name || "sociality-wallpaper");
        const uploaded = await socialityRequest("/api/preferences/media", { method: "POST", body: form });
        const mediaId = String(uploaded.mediaId || "");
        if (!mediaId) throw new Error("Le serveur n'a pas confirmé l'enregistrement du fond.");
        setWallpaperServerMediaId(mediaId);
        setWallpaperMediaKey("");
        setWallpaperMediaType("image");
        setWallpaperMediaUrl(`/api/preferences/media/${encodeURIComponent(mediaId)}`);
        setWallpaperStyle("custom");
        setWallpaperTone("auto");
        setWallpaperDetectedTone(detectedTone);
        setWallpaperPromptSeen(true);
        notify("Photo enregistrée sur SOCIALITY. Elle suivra ton compte sur tes autres appareils.");
      } else {
        const mediaKey = await saveSocialityMedia(file);
        const mediaUrl = URL.createObjectURL(file);
        setWallpaperServerMediaId("");
        setWallpaperMediaKey(mediaKey);
        setWallpaperMediaType("video");
        setWallpaperMediaUrl(mediaUrl);
        setWallpaperStyle("custom");
        setWallpaperTone("auto");
        setWallpaperDetectedTone(detectedTone);
        setWallpaperPromptSeen(true);
        notify("Vidéo de fond activée sur cet appareil. La synchronisation serveur concerne les images JPG, PNG et WebP.");
      }
    } catch (error) {
      notify(error?.message || "Impossible d'enregistrer ce fond.");
    }
  };

  const deleteServerWallpaper = async () => {
    if (!wallpaperServerMediaId) return;
    try {
      const result = await socialityRequest(`/api/preferences/media/${encodeURIComponent(wallpaperServerMediaId)}`, { method: "DELETE" });
      setWallpaperServerMediaId(""); setWallpaperMediaKey(""); setWallpaperMediaType(""); setWallpaperMediaUrl(""); setWallpaperStyle("fond-2");
      setSavedThemes((items) => items.map((theme) => theme.wallpaperServerMediaId === wallpaperServerMediaId
        ? { ...theme, wallpaperServerMediaId: "", wallpaperStyle: "fond-2" } : theme));
      appearanceSyncRef.current.revision = Number(result.revision || appearanceSyncRef.current.revision + 1);
      appearanceSyncRef.current.lastSynced = "";
      notify("Le fond a été supprimé du stockage privé de ton compte.");
    } catch (error) {
      notify(error?.message || "Suppression du fond impossible.");
    }
  };

  const updateInterest = (topic, amount = 0.5) => {
    if (!topic || topic === "Tout") return;
    setInterestScores((current) => ({ ...current, [topic]: Math.max(0, Math.min(12, (current[topic] ?? 1) + amount)) }));
  };

  const recordPostSignal = (post, amount = 0.6) => {
    updateInterest(post.category, amount);
    const creatorId = post.author?.id || post.author?.name;
    if (creatorId) {
      setCreatorAffinity((current) => ({ ...current, [creatorId]: Math.min(8, (current[creatorId] || 0) + amount) }));
    }
  };

  const algorithmScore = (post) => {
    const postCreatedAt = Number(post.createdAt) || algorithmNow;
    const hoursOld = algorithmNow > 0 ? Math.max(0, (algorithmNow - postCreatedAt) / 3600000) : 0;
    const freshness = 3.4 * Math.exp(-hoursOld / 42);
    const affinity = Math.min(4.4, (interestScores[post.category] ?? 1) * 0.56);
    const followed = !!following[post.author?.name];
    const followBoost = followed ? 2.5 : 0;
    const creatorId = post.author?.id || post.author?.name;
    const relationship = Math.min(1.7, (creatorAffinity[creatorId] || 0) * 0.28);
    const meaningfulEngagement = Math.min(1.9, Math.log1p((post.likes || 0) * 0.08 + (post.comments || 0) * 0.7) / 2.1);
    const saveSignal = saved[post.id] ? 0.45 : 0;
    const likeSignal = liked[post.id] ? 0.2 : 0;
    const ownBoost = post.own ? 0.35 : 0;
    const negativeFeedback = Math.min(4.5, (mutedCategories[post.category] || 0) * 1.45);
    return freshness + affinity + followBoost + relationship + meaningfulEngagement + saveSignal + likeSignal + ownBoost - negativeFeedback;
  };

  const rankForYou = (items) => {
    const pending = items.map((post, index) => ({ post, index, score: algorithmScore(post) }));
    const ranked = [];
    const creatorCounts = {};
    const categoryCounts = {};
    let previousCreator = null;

    while (pending.length) {
      let bestIndex = 0;
      let bestScore = -Infinity;
      pending.forEach((entry, index) => {
        const creator = entry.post.author?.id || entry.post.author?.name || "unknown";
        const topic = entry.post.category || "Autre";
        const diversityFactor = recommendationFrequency === "high" ? 1.65 : recommendationFrequency === "low" ? 0.55 : 1;
        const repeatPenalty = ((creatorCounts[creator] || 0) * 1.25 + (categoryCounts[topic] || 0) * 0.32 + (creator === previousCreator ? 1.1 : 0)) * diversityFactor;
        const diversifiedScore = entry.score - repeatPenalty + (1 / (entry.index + 1)) * 0.001;
        if (diversifiedScore > bestScore) {
          bestScore = diversifiedScore;
          bestIndex = index;
        }
      });
      const [chosen] = pending.splice(bestIndex, 1);
      ranked.push(chosen.post);
      const creator = chosen.post.author?.id || chosen.post.author?.name || "unknown";
      const topic = chosen.post.category || "Autre";
      creatorCounts[creator] = (creatorCounts[creator] || 0) + 1;
      categoryCounts[topic] = (categoryCounts[topic] || 0) + 1;
      previousCreator = creator;
    }
    return ranked;
  };

  const hidePostFromFeed = (post) => {
    setHiddenPosts((current) => ({ ...current, [post.id]: true }));
    setOpenPostMenu(null);
    notify("Cette publication ne sera plus proposée dans ton fil.");
  };

  const showLessFromTopic = (post) => {
    setMutedCategories((current) => ({ ...current, [post.category]: Math.min(5, (current[post.category] || 0) + 1) }));
    setInterestScores((current) => ({ ...current, [post.category]: Math.max(0.2, (current[post.category] ?? 1) - 1.1) }));
    setOpenPostMenu(null);
    notify(`SOCIALITY proposera moins de contenu « ${post.category} ».`);
  };

  const visiblePosts = useMemo(() => {
    let list = [...posts];
    if (page !== "Profil") list = list.filter((post) => !hiddenPosts[post.id]);
    if (page === "Enregistrés") list = list.filter((post) => saved[post.id]);
    if (page === "Profil") list = list.filter((post) => post.own);
    if (page === "Accueil" && (feedMode === "Abonnements" || feedTab === "Abonnements")) list = list.filter((post) => post.own || following[post.author?.id] || following[post.author?.name]);
    if (page === "Accueil" && feedMode === "Amis") {
      const followerIds = new Set(followersAccounts.map((person) => String(person.id)));
      const mutualIds = new Set(followingAccounts.map((person) => String(person.id)).filter((id) => followerIds.has(id)));
      list = list.filter((post) => post.own || mutualIds.has(String(post.author?.id || post.authorId || "")));
    }
    if (page === "Accueil" && feedMode === "Mes intérêts") list = list.filter((post) => (interestScores[post.category] ?? 0) > 0 && !(mutedCategories[post.category] > 0));
    if (page === "Accueil" && category !== "Tout") list = list.filter((post) => post.category === category);
    const term = search.trim().toLowerCase();
    if (term) list = list.filter((post) => `${post.text} ${post.author?.name} ${post.author?.handle} ${post.category} ${(post.tags || []).join(" ")}`.toLowerCase().includes(term));
    if (page === "Accueil" && (feedMode === "Pour toi" || feedMode === "Mes intérêts") && algoPersonalization && !algoChronological && recommendationIntensity > 0) {
      const originalOrder = new Map(list.map((post,index)=>[post.id,index]));
      const rankedOrder = new Map(rankForYou(list).map((post,index)=>[post.id,index]));
      const mix = recommendationIntensity / 100;
      list.sort((a,b)=>((rankedOrder.get(a.id)||0)*mix+(originalOrder.get(a.id)||0)*(1-mix))-((rankedOrder.get(b.id)||0)*mix+(originalOrder.get(b.id)||0)*(1-mix)));
    } else list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return list;
  }, [posts, saved, liked, page, feedTab, feedMode, following, followingAccounts, followersAccounts, category, search, interestScores, mutedCategories, hiddenPosts, creatorAffinity, algoPersonalization, algoChronological, recommendationIntensity, recommendationFrequency]);

  const lastMessage = (id) => (chatMessages[id] || []).slice(-1)[0];
  const filteredConversations = [...chatContacts].filter((person) => {
    const matchesSearch = `${person.name} ${person.handle}`.toLowerCase().includes(messageSearch.toLowerCase());
    if (!matchesSearch) return false;
    if (messagesTab === "Non lus" && !(unread[person.id] > 0)) return false;
    if (messagesTab === "Groupes" && !person.group) return false;
    if (messagesTab === "Épinglés" && !pinnedChats[person.id]) return false;
    if (messagesTab === "Archivés" && !archivedChats[person.id]) return false;
    if (messagesTab !== "Archivés" && archivedChats[person.id]) return false;
    return true;
  }).sort((a,b) => Number(!!pinnedChats[b.id]) - Number(!!pinnedChats[a.id]));

  const goTo = (destination) => {
    if (destination !== "Studio vidéo" && cameraStream) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
      cameraStream.getTracks().forEach((track) => track.stop());
      setCameraStream(null);
      setIsVideoRecording(false);
    }
    setUniverseMenuOpen(false);
    setProfileMenuOpen(false);
    setPage(destination);
    setSearch("");
    setSearchUsers([]);
    setSearchFocused(false);
    setNotificationsOpen(false);
    if (destination !== "Accueil") setCategory("Tout");
    if (destination === "Messages") setMobileChatOpen(false);
  };

  const selectThemePreference = (preference) => {
    // SOCIALITY utilise actuellement un thème sombre unique pour éviter les composants à contraste incohérent.
    setThemePreference("dark");
    setThemeMenuOpen(false);
    if (preference !== "dark") notify("Le thème clair est temporairement retiré pendant l'harmonisation de l'interface. SOCIALITY reste en mode sombre.");
    else notify("Mode sombre SOCIALITY activé.");
  };

  const openCreate = () => {
    setPostPublishing(false);
    setEditingPostId(null); setDraft(""); setDraftMedia(null); setDraftMediaList([]);
    setDraftTags(""); setDraftMentions(""); setDraftLocation(""); setDraftAudience("Public");
    setDraftPollQuestion(""); setDraftPollOptions("Oui,Non"); setDraftScheduleAt("");
    setDraftCategory("Lifestyle"); setModal("create");
  };

  const openCreateHub = () => setModal("create-hub");

  const openPhotoPost = () => {
    openCreate();
    setDraftMedia(null);
    setDraftMediaList([]);
    window.setTimeout(() => document.getElementById("sociality-post-media-input")?.click(), 80);
  };

  const chooseMedia = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    const accepted = files.filter((file) => ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"].includes(file.type));
    if (accepted.length !== files.length) { notify("Formats acceptés pour une publication : JPG, PNG, WebP, MP4 ou WebM. Aucun fichier n’a été ajouté."); return; }
    if (!accepted.length) { notify("Choisis une image ou une vidéo."); return; }
    if (accepted.length > 6) { notify("Six médias maximum par publication dans cette bêta."); return; }
    if (accepted.some((file) => file.size > (file.type.startsWith("video/") ? 50 : 20) * 1024 * 1024)) { notify("Limite par média : 20 Mo pour une image et 50 Mo pour une vidéo."); return; }
    if (accepted.reduce((sum, file) => sum + file.size, 0) > 80 * 1024 * 1024) { notify("La taille totale ne peut pas dépasser 80 Mo."); return; }
    const picked = accepted.map((file) => ({ url: URL.createObjectURL(file), type: file.type, name: file.name, file }));
    setDraftMediaList(picked); setDraftMedia(picked[0]);
  };

  const persistMediaItems = async (items = []) => Promise.all(items.map(async (item) => {
    if (item.mediaKey) {
      const url = item.url || await restoreSocialityMedia(item.mediaKey);
      if (!url) throw new Error(`Le média « ${item.name || "sans nom"} » est introuvable dans le stockage local. Réimporte-le avant de continuer.`);
      return { url, mediaKey: item.mediaKey, type: item.type, name: item.name };
    }
    if (!item.file) throw new Error(`Le fichier « ${item.name || "média"} » n'est plus disponible. Réimporte-le avant de continuer.`);
    const mediaKey = await saveSocialityMedia(item.file);
    return { url: item.url || URL.createObjectURL(item.file), mediaKey, type: item.type, name: item.name };
  }));

  const publishPost = async () => {
    if (!requireAccount()) return;
    if (postPublishing) return;
    const content = draft.trim();
    const selected = draftMediaList.length ? draftMediaList : (draftMedia ? [draftMedia] : []);
    if (!content && !selected.length) return notify("Ajoute un texte ou un média avant de publier.");
    if (draftPollQuestion.trim()) return notify("Les sondages serveur ne sont pas encore activés. Supprime la question du sondage ou conserve-la dans ton brouillon.");
    const editing = editingPostId ? posts.find((item) => String(item.id) === String(editingPostId)) : null;
    if (editing && (!editing.serverBacked || !editing.own)) return notify("Tu peux modifier uniquement une publication serveur qui t'appartient.");
    setPostPublishing(true);

    let preparedMedia = null;
    let mediaCompleteStarted = false;
    try {
      let result;
      if (selected.length) {
        // Compress images sequentially so low-memory phones do not allocate several full-size bitmaps at once.
        const uploadFiles = [];
        for (const item of selected) uploadFiles.push(await optimizeSocialityImageUpload(item.file));
        // Never send binary files through a Vercel Function request body. Vercel
        // applies a small request payload limit, so obtain short-lived signed
        // URLs, upload each file directly to Neon Object Storage, then commit
        // only the signed metadata through our Node API.
        preparedMedia = await socialityRequest("/api/posts/media-upload", {
          method: "POST",
          body: {
            action: "prepare",
            postId: editing ? String(editing.id) : undefined,
            replaceMedia: Boolean(editing),
            files: selected.map((item, index) => ({
              fileName: uploadFiles[index]?.name || item.name || item.file?.name || "sociality-media",
              mimeType: uploadFiles[index]?.type || item.file?.type || item.type,
              sizeBytes: Number(uploadFiles[index]?.size || item.file?.size || 0),
            })),
          },
        });
        if (!preparedMedia?.ok || !Array.isArray(preparedMedia.items) || preparedMedia.items.length !== selected.length) {
          throw new Error("SOCIALITY n'a pas pu préparer le transfert sécurisé des médias.");
        }

        for (let index = 0; index < selected.length; index += 1) {
          const item = selected[index];
          const uploadFile = uploadFiles[index];
          const signed = preparedMedia.items[index];
          if (!uploadFile || !signed?.uploadUrl || !signed?.ticket || !signed?.uploadHeaders) {
            throw new Error(`Le transfert du média ${index + 1} n'a pas pu être préparé. Réimporte le fichier.`);
          }
          await new Promise((resolve, reject) => {
            const request = new XMLHttpRequest();
            request.open("PUT", signed.uploadUrl, true);
            Object.entries(signed.uploadHeaders).forEach(([name, value]) => request.setRequestHeader(name, value));
            request.timeout = 480000;
            request.addEventListener("load", () => {
              if (request.status >= 200 && request.status < 300) resolve();
              else {
                const detail = describeStorageUploadResponse(request);
                reject(new Error(`Neon a refusé « ${item.name || `média ${index + 1}`} » (HTTP ${request.status})${detail ? ` · ${detail}` : ""}. Vérifie le bucket, les autorisations et le CORS du stockage.`));
              }
            });
            request.addEventListener("error", () => reject(new Error("Le navigateur n'a pas pu joindre le stockage Neon. Vérifie le CORS du bucket et ta connexion.")));
            request.addEventListener("timeout", () => reject(new Error(`Le transfert de « ${item.name || `média ${index + 1}`} » a expiré. Réessaie avec une connexion stable.`)));
            request.send(uploadFile);
          });
        }

        mediaCompleteStarted = true;
        result = await socialityRequest("/api/posts/media-upload", {
          method: "POST",
          body: {
            action: "complete",
            postId: preparedMedia.postId,
            replaceMedia: Boolean(editing),
            tickets: preparedMedia.items.map((item) => item.ticket),
            content,
            visibility: ({ "Public": "public", "Abonnés": "followers", "Amis proches": "close_friends", "Privé": "private" })[draftAudience] || "public",
            category: draftCategory || "Tout",
            hashtags: draftTags,
            mentions: draftMentions,
            location: draftLocation.trim(),
          },
        });
      } else {
        // Text-only posts and edits retain their existing route and behavior.
        // Media edits also use the direct-upload route above; this branch handles text-only posts and edits.
        const form = new FormData();
        form.set("content", content);
        form.set("visibility", ({ "Public": "public", "Abonnés": "followers", "Amis proches": "close_friends", "Privé": "private" })[draftAudience] || "public");
        form.set("category", draftCategory || "Tout");
        form.set("hashtags", draftTags);
        form.set("mentions", draftMentions);
        form.set("location", draftLocation.trim());
        form.set("replaceMedia", selected.length ? "true" : "false");
        for (const item of selected) {
          if (!item.file) throw new Error(`Le fichier « ${item.name || "média"} » n'est plus disponible. Réimporte-le avant de publier.`);
          form.append("media", item.file, item.name || item.file.name || "media");
        }
        const endpoint = editing ? `/api/posts/${encodeURIComponent(canonicalPostId(editing))}` : "/api/posts";
        result = await socialityRequest(endpoint, { method: editing ? "PATCH" : "POST", body: form });
      }

      const row = result.post || {};
      const post = mapServerPost({ ...row, username: profile.username, display_name: profile.name, avatar_url: profile.avatar }, serverUserId);
      if (editing) setPosts((current) => current.map((item) => String(item.id) === String(editing.id) ? post : item));
      else setPosts((current) => [post, ...current.filter((item) => String(item.id) !== String(post.id))]);
      selected.forEach((item) => { if (item.url?.startsWith("blob:")) URL.revokeObjectURL(item.url); });
      setDraft(""); setDraftMedia(null); setDraftMediaList([]); setDraftTags(""); setDraftMentions(""); setDraftLocation(""); setDraftAudience("Public"); setDraftPollQuestion(""); setDraftPollOptions("Oui,Non"); setEditingPostId(null); setModal(""); setPage("Accueil"); setFeedTab("Pour toi");
      notify(editing ? "Publication et médias enregistrés sur SOCIALITY." : "Publication et médias enregistrés sur le serveur SOCIALITY.");
      void refreshServerFeed();
    } catch (error) {
      // Abort removes only orphaned uploads; the server checks whether a ticket
      // has already been attached to a committed post before deleting an object.
      // Once completion is sent, PostgreSQL may already have committed.
      // Never race an uncertain commit with an abort that could delete referenced media.
      if (preparedMedia?.items?.length && !mediaCompleteStarted) {
        await socialityRequest("/api/posts/media-upload", {
          method: "POST",
          body: { action: "abort", tickets: preparedMedia.items.map((item) => item.ticket) },
        }).catch(() => {});
      }
      notify(error?.message || "La publication n'a pas pu être enregistrée. Ton brouillon est conservé.");
    } finally {
      setPostPublishing(false);
    }
  };

  const publishStudioVideo = async (file, metadata = {}, onProgress = () => {}) => {
    if (!requireAccount()) throw new Error("Connecte-toi à ton compte SOCIALITY pour publier cette vidéo.");
    if (!file || typeof file.slice !== "function" || !Number.isFinite(file.size) || file.size <= 0) {
      throw new Error("Le fichier vidéo exporté est introuvable. Exporte ton montage avant de publier.");
    }
    if (file.size > 50 * 1024 * 1024) {
      throw new Error("La vidéo exportée dépasse la limite serveur de 50 Mo. Réduis sa durée ou sa qualité, puis exporte-la à nouveau.");
    }
    const mimeType = String(file.type || "video/webm").toLowerCase().includes("mp4") ? "video/mp4" : "video/webm";
    const prepared = await socialityRequest("/api/posts/video-upload", {
      method: "POST",
      body: {
        action: "prepare",
        fileName: file.name || `sociality-video.${mimeType === "video/mp4" ? "mp4" : "webm"}`,
        mimeType,
        sizeBytes: file.size,
      },
    });
    if (!prepared?.ok || !prepared.ticket || !prepared.uploadUrl || !prepared.uploadHeaders) {
      throw new Error("Neon n'a pas préparé l'envoi direct de la vidéo.");
    }

    let completeStarted = false;
    try {
      await new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("PUT", prepared.uploadUrl, true);
        Object.entries(prepared.uploadHeaders).forEach(([name, value]) => request.setRequestHeader(name, value));
        request.upload.addEventListener("progress", (event) => {
          if (event.lengthComputable) onProgress(Math.min(94, Math.round((event.loaded / event.total) * 94)));
        });
        request.addEventListener("load", () => {
          if (request.status >= 200 && request.status < 300) resolve();
          else reject(new Error(`Neon a refusé le transfert de la vidéo (HTTP ${request.status}). Vérifie la configuration CORS du bucket.`));
        });
        request.addEventListener("error", () => reject(new Error("Le navigateur n'a pas pu joindre Neon Object Storage. Vérifie la configuration CORS du bucket et ta connexion.")));
        request.addEventListener("timeout", () => reject(new Error("Le transfert vidéo a expiré. Réessaie avec une connexion stable.")));
        request.timeout = 480000;
        request.send(file);
      });
      onProgress(96);
      completeStarted = true;
      const published = await socialityRequest("/api/posts/video-upload", {
        method: "POST",
        body: {
          action: "complete",
          ticket: prepared.ticket,
          content: String(metadata.caption || "").trim().slice(0, 5000),
          visibility: ({ Public: "public", "Abonnés": "followers", "Privé": "private" })[metadata.audience] || "public",
          category: String(metadata.category || "Créativité").slice(0, 40),
          enhancementMode: ["none", "standard", "premium"].includes(String(metadata.enhancementMode || "standard")) ? String(metadata.enhancementMode || "standard") : "standard",
        },
      });
      const row = published?.post;
      if (!published?.ok || !row?.id || !Array.isArray(row.media_items) || !row.media_items.length) {
        throw new Error("SOCIALITY n'a pas confirmé l'enregistrement complet de la vidéo. Aucune publication ne sera annoncée.");
      }
      const post = mapServerPost({
        ...row,
        username: profile.username,
        display_name: profile.name,
        avatar_url: profile.avatar,
      }, serverUserId);
      if (!post.serverBacked || post.mediaType !== "video" || !post.image) {
        throw new Error("La publication n'a pas pu être relue correctement depuis Neon. Actualise le fil avant de réessayer.");
      }
      onProgress(100);
      setPosts((current) => [post, ...current.filter((item) => String(item.id) !== String(post.id))]);
      setPage("Accueil");
      setFeedTab("Pour toi");
      setFeedMode("Pour toi");
      void refreshServerFeed();
      if (published.videoJob?.id) notify(`Vidéo publiée. ALGO ${published.videoJob.mode === "premium" ? "Pro" : "Standard"} est en file de traitement.`);
      else notify("Vidéo publiée et relue depuis Neon. Elle est disponible dans le fil SOCIALITY.");
      return { ok: true, post, videoJob: published.videoJob || null };
    } catch (error) {
      // Only delete an upload when finalization was never sent. If the network
      // drops after complete starts, PostgreSQL may already have committed it.
      if (!completeStarted) {
        await socialityRequest("/api/posts/video-upload", {
          method: "POST",
          body: { action: "abort", ticket: prepared.ticket },
        }).catch(() => {});
      }
      throw error;
    }
  };

  const publishStory = async () => {
    if (storyPublishing) return;
    if (!requireAccount()) return;
    const content = storyText.trim();
    if (!content && !storyMedia?.file && !storyAudio?.file && storyInteractiveType === "none") return notify("Ajoute du texte, un média, un audio ou un sticker avant de publier ta story.");
    if (storyInteractiveType !== "none") {
      if (!storyInteractivePrompt.trim()) return notify("Ajoute une question ou un titre au sticker.");
      if (["poll", "quiz"].includes(storyInteractiveType)) {
        const options = storyInteractiveOptions.map((label) => String(label || "").trim()).filter(Boolean).slice(0, 4);
        if (options.length < 2) return notify("Ton sondage ou quiz doit comporter au moins deux choix.");
        if (storyInteractiveType === "quiz") {
          const correctIndex = Number(String(storyCorrectOption).replace("option-", "")) - 1;
          if (correctIndex < 0 || !String(storyInteractiveOptions[correctIndex] || "").trim()) return notify("Choisis une bonne réponse parmi les options renseignées.");
        }
      }
      if (storyInteractiveType === "link") {
        try { const parsed = new URL(storyInteractiveLink.trim()); if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error(); }
        catch { return notify("Le sticker lien doit utiliser une adresse HTTPS valide."); }
      }
    }
    const form = new FormData();
    form.set("content", content);
    form.set("audience", ({ "Public": "public", "Abonnés": "followers", "Amis proches": "close_friends" })[storyAudience] || "followers");
    form.set("appearance", JSON.stringify({ background: storyBackground, textColor: storyTextColor, font: storyTextFont, position: storyTextPosition, align: storyTextAlign }));
    if (storyInteractiveType !== "none") {
      const interactive = { type: storyInteractiveType, prompt: storyInteractivePrompt.trim() };
      if (["poll", "quiz"].includes(storyInteractiveType)) {
        interactive.options = storyInteractiveOptions.map((label) => String(label || "").trim()).filter(Boolean).slice(0, 4);
      }
      if (storyInteractiveType === "quiz") interactive.correctOptionId = storyCorrectOption;
      if (storyInteractiveType === "link") { interactive.url = storyInteractiveLink.trim(); interactive.label = storyInteractiveLinkLabel.trim() || "Ouvrir le lien"; }
      form.set("interactive", JSON.stringify(interactive));
    }
    if (storyMedia?.file) {
      const type = storyMedia.type || storyMedia.file.type || "application/octet-stream";
      const normalized = storyMedia.file.type === type ? storyMedia.file : new File([storyMedia.file], storyMedia.name || "story-media", { type });
      form.set("media", normalized, storyMedia.name || normalized.name || "story-media");
    }
    if (storyAudio?.file) form.set("audio", storyAudio.file, storyAudio.name || "story-audio");
    setStoryPublishing(true);
    try {
      const result = await socialityRequest("/api/stories", { method: "POST", body: form });
      if (!result?.story?.id) throw new Error("Le serveur n'a pas confirmé l'enregistrement de la story.");
      const story = mapServerStory({ ...(result.story || {}), author_id: serverUserId, username: profile.username, display_name: profile.name, avatar_url: profile.avatar });
      setStories((current) => [story, ...current.filter((entry) => String(entry.id) !== String(story.id))]);
      if (storyMedia?.url) URL.revokeObjectURL(storyMedia.url);
      if (storyAudio?.url) URL.revokeObjectURL(storyAudio.url);
      setStoryText(""); setStoryMedia(null); setStoryAudio(null); setStoryInteractiveType("none"); setStoryInteractivePrompt(""); setStoryInteractiveOptions(["Oui", "Non"]); setStoryCorrectOption("option-1"); setStoryInteractiveLink(""); setStoryInteractiveLinkLabel("Ouvrir le lien"); setModal(""); setPage("Accueil");
      notify("Story publiée sur SOCIALITY. Elle expirera dans 24 heures.");
      void refreshServerFeed();
    } catch (error) {
      const statusText = error?.status ? ` (HTTP ${error.status})` : "";
      notify(`${error?.message || "Story non publiée. Ton média et ton texte restent dans le studio."}${statusText}`);
    } finally {
      setStoryPublishing(false);
    }
  };

  const openStoryComposer = () => {
    setStoryText("");
    setStoryMedia(null);
    setStoryAudio(null);
    setStoryInteractiveType("none");
    setStoryInteractivePrompt("");
    setModal("story");
  };

  const openStory = async (story, sequence = null, sequenceIndex = 0) => {
    if (!story) return;
    if (Array.isArray(sequence) && sequence.length) {
      setActiveStorySequence(sequence);
      setActiveStoryIndex(Math.max(0, Math.min(sequence.length - 1, sequenceIndex)));
    } else {
      setActiveStorySequence([story]);
      setActiveStoryIndex(0);
    }
    setStoryResponseDraft("");
    setActiveStory(story);
    setStories((current) => current.map((entry) => String(entry.id) === String(story.id) ? { ...entry, seen: true } : entry));
    setModal("story-view");
    if (story.serverBacked && !story.isArchived && serverAuthStatus === "authenticated") {
      if (["poll", "quiz", "question"].includes(story.interactive?.type)) {
        try {
          const response = await socialityRequest(`/api/stories/${encodeURIComponent(story.id)}/responses`, { method: "GET" });
          setStoryResponseState((current) => ({ ...current, [String(story.id)]: response }));
        } catch (responseError) {
          if (responseError?.status !== 401) console.warn("SOCIALITY_STORY_INTERACTION_UNAVAILABLE", responseError?.status || "network");
        }
      }
      try {
        const result = await socialityRequest(`/api/stories/${encodeURIComponent(story.id)}/view`, { method: "POST", body: {} });
        setActiveStory((current) => current && String(current.id) === String(story.id) ? { ...current, seen: true, viewsCount: result.viewsCount ?? current.viewsCount } : current);
        if (result.viewsCount !== null && result.viewsCount !== undefined) {
          setStories((current) => current.map((entry) => String(entry.id) === String(story.id) ? { ...entry, viewsCount: result.viewsCount } : entry));
        }
      } catch (error) {
        if (error?.status !== 401) console.warn("SOCIALITY_STORY_VIEW_UNAVAILABLE", error?.status || "network");
      }
    }
  };

  const openStoryGroup = (group) => {
    if (!Array.isArray(group?.stories) || !group.stories.length) return;
    void openStory(group.stories[0], group.stories, 0);
  };

  const stepStorySequence = (direction) => {
    const sequence = activeStorySequence;
    if (!Array.isArray(sequence) || sequence.length < 2) return;
    const nextIndex = activeStoryIndex + direction;
    if (nextIndex < 0 || nextIndex >= sequence.length) {
      setModal("");
      setActiveStorySequence([]);
      setActiveStoryIndex(0);
      return;
    }
    void openStory(sequence[nextIndex], sequence, nextIndex);
  };

  const handleFeedDoubleTap = (event, post) => {
    if (event.target?.closest?.("button, a, input, textarea, select")) return;
    if (!(liked[post.id] ?? post.likedByMe)) void toggleLike(post);
    setFeedLikeBurst(String(post.id));
    if (feedLikeBurstTimerRef.current) window.clearTimeout(feedLikeBurstTimerRef.current);
    feedLikeBurstTimerRef.current = window.setTimeout(() => setFeedLikeBurst(""), 760);
  };

  const handleReelDoubleTap = (event, reel) => {
    if (event.target?.closest?.("button, a, input, textarea, select")) return;
    if (!(reelLikes[reel.id] ?? reel.likedByMe)) void toggleReelLike(reel);
    setReelLikeBurst(String(reel.id));
    if (reelLikeBurstTimerRef.current) window.clearTimeout(reelLikeBurstTimerRef.current);
    reelLikeBurstTimerRef.current = window.setTimeout(() => setReelLikeBurst(""), 760);
  };

  useEffect(() => {
    if (modal !== "story-view" || !activeStory) return undefined;
    const timer = window.setTimeout(() => {
      if (activeStorySequence.length > 1) {
        const nextIndex = activeStoryIndex + 1;
        if (nextIndex < activeStorySequence.length) {
          void openStory(activeStorySequence[nextIndex], activeStorySequence, nextIndex);
        } else {
          setModal("");
          setActiveStorySequence([]);
          setActiveStoryIndex(0);
        }
      } else {
        setModal("");
        setActiveStorySequence([]);
        setActiveStoryIndex(0);
      }
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [modal, activeStory?.id, activeStorySequence, activeStoryIndex]);

  const submitStoryResponse = async (story, optionId) => {
    if (!story?.serverBacked || story.isArchived) return notify("Cette interaction n'est plus disponible.");
    try {
      const result = await socialityRequest(`/api/stories/${encodeURIComponent(story.id)}/responses`, { method: "POST", body: { optionId } });
      setStoryResponseState((current) => ({ ...current, [String(story.id)]: result }));
      notify(result.isCorrect === true ? "Bonne réponse !" : result.isCorrect === false ? "Réponse enregistrée. Voici la bonne réponse." : "Vote enregistré.");
    } catch (error) {
      notify(error?.message || "Ton choix n'a pas pu être enregistré.");
    }
  };

  const submitStoryQuestion = async (story) => {
    const answer = storyResponseDraft.trim();
    if (!answer) return notify("Écris une réponse avant de l'envoyer.");
    if (!story?.serverBacked || story.isArchived) return notify("Cette question n'est plus disponible.");
    try {
      const result = await socialityRequest(`/api/stories/${encodeURIComponent(story.id)}/responses`, { method: "POST", body: { answer } });
      setStoryResponseState((current) => ({ ...current, [String(story.id)]: result }));
      setStoryResponseDraft("");
      notify("Ta réponse a été envoyée au créateur.");
    } catch (error) { notify(error?.message || "Réponse non envoyée."); }
  };

  const deleteActiveStory = async () => {
    const story = activeStory;
    if (!story?.serverBacked || String(story.authorId || story.personId || "") !== String(serverUserId)) {
      return notify("Tu peux supprimer uniquement tes stories enregistrées sur le serveur.");
    }
    if (!window.confirm("Supprimer cette story ?")) return;
    try {
      await socialityRequest(`/api/stories/${encodeURIComponent(story.id)}`, { method: "DELETE" });
      setStories((current) => current.filter((item) => String(item.id) !== String(story.id)));
      setStoryArchive((current) => current.filter((item) => String(item.id) !== String(story.id)));
      setHighlights((current) => current.filter((item) => String(item.story?.id) !== String(story.id)));
      setStoryResponseState((current) => { const next = { ...current }; delete next[String(story.id)]; return next; });
      setActiveStory(null);
      setModal("");
      notify("Story supprimée.");
    } catch (error) {
      notify(error?.message || "La story n'a pas pu être supprimée.");
    }
  };

  const openGroupCreator = () => {
    setGroupDraft({ name: "", description: "", participantIds: [], visibility: "Privé" });
    setModal("group-create");
  };

  // Store actual SOCIALITY user IDs, not the local conversation IDs used by the inbox.
  const toggleGroupParticipant = (userId) => setGroupDraft((current) => ({
    ...current,
    participantIds: current.participantIds.includes(String(userId))
      ? current.participantIds.filter((item) => item !== String(userId))
      : [...current.participantIds, String(userId)],
  }));

  const createChatGroup = async () => {
    if (!requireAccount() || groupSubmitting) return;
    const name = groupDraft.name.trim();
    const participantUserIds = [...new Set(groupDraft.participantIds.map(String))];
    if (name.length < 2 || !participantUserIds.length) {
      notify("Donne un nom au groupe et sélectionne au moins une personne.");
      return;
    }
    setGroupSubmitting(true);
    try {
      const created = await socialityRequest("/api/conversations", {
        method: "POST",
        body: {
          type: "group",
          name,
          description: groupDraft.description.trim(),
          participantUserIds,
          visibility: groupDraft.visibility === "Sur invitation" ? "invite" : "private",
        },
      });
      const conversationId = String(created.conversationId || "");
      if (!conversationId) throw new Error("Le serveur n'a pas retourné l'identifiant du groupe.");
      const fallbackGroup = {
        id: conversationId, conversationId, userId: "", username: "", name,
        description: groupDraft.description.trim(), visibility: groupDraft.visibility,
        handle: `${participantUserIds.length + 1} membres`, avatar: "", group: true,
        members: participantUserIds.length + 1, memberIds: participantUserIds,
        memberProfiles: [], lastMessage: "", lastMessageAt: null, serverBacked: true,
      };
      setChatContacts((current) => [fallbackGroup, ...current.filter((item) => String(item.id) !== conversationId)]);
      setActiveChat(conversationId);
      setMessagesLoadError("");
      setChatMessages((current) => ({ ...current, [conversationId]: [] }));
      setMobileChatOpen(true);
      setPage("Messages");
      setModal("");
      setGroupDraft({ name: "", description: "", participantIds: [], visibility: "Privé" });
      void socialityRequest("/api/conversations", { method: "GET" }).then((refreshed) => {
        const conversations = (Array.isArray(refreshed.conversations) ? refreshed.conversations : []).map(mapServerConversation);
        setChatContacts((current) => [current.find((item) => String(item.id) === conversationId) || fallbackGroup, ...conversations.filter((item) => String(item.id) !== conversationId)]);
      }).catch((refreshError) => console.warn("SOCIALITY_GROUP_LIST_REFRESH_DEFERRED", refreshError?.code || refreshError?.status || "network"));
      notify("Groupe créé et enregistré sur le serveur SOCIALITY.");
    } catch (error) {
      notify(error?.message || "Le groupe n'a pas pu être créé. Réessaie.");
    } finally {
      setGroupSubmitting(false);
    }
  };

  const stopVideoCamera = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") mediaRecorderRef.current.stop();
    cameraStream?.getTracks?.().forEach((track) => track.stop());
    setCameraStream(null);
    setIsVideoRecording(false);
  };

  const startVideoCamera = async (facing = cameraFacing) => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("La caméra n'est pas disponible dans ce navigateur ou cette connexion. Utilise l'import vidéo.");
      return false;
    }
    try {
      cameraStream?.getTracks?.().forEach((track) => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { facingMode: { ideal: facing }, width: { ideal: 1080 }, height: { ideal: 1920 }, frameRate: { ideal: 30, max: 30 } },
      });
      setCameraStream(stream);
      setCameraFacing(facing);
      setCameraError("");
      return true;
    } catch (error) {
      const message = error?.name === "NotAllowedError" ? "Autorise l'accès à la caméra et au microphone pour filmer." : error?.name === "NotFoundError" ? "Aucune caméra compatible n'a été détectée." : "Impossible d'ouvrir la caméra. Vérifie qu'elle n'est pas utilisée par une autre application.";
      setCameraError(message);
      return false;
    }
  };

  const openVideoStudio = () => {
    // Libère les ressources de la session précédente avant d'ouvrir un nouveau projet.
    cameraStream?.getTracks?.().forEach((track) => track.stop());
    if (videoStudioMedia?.url) URL.revokeObjectURL(videoStudioMedia.url);
    if (videoStudioAudio?.url) URL.revokeObjectURL(videoStudioAudio.url);
    if (videoStudioExportUrl) URL.revokeObjectURL(videoStudioExportUrl);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    setCameraStream(null);
    setVideoStudioMedia(null); setVideoStudioCaption(""); setVideoStudioCategory("Créativité"); setVideoStudioAudience("Public");
    setVideoStudioFilter("none"); setVideoStudioMusic("Son original"); setVideoStudioSpeed("1"); setVideoStudioMuted(false);
    setVideoStudioComments(true); setVideoStudioDuration(0); setVideoStudioTrimStart(0); setVideoStudioTrimEnd(0);
    setVideoStudioTitle(""); setVideoStudioAudio(null); setVideoStudioKeyframes([]); setVideoStudioExportUrl(""); setVideoStudioExportFile(null); setVideoStudioProjectName("Mon montage");
    setRecordingSeconds(0); setIsVideoRecording(false); setVideoStudioStep(1); setVideoStudioFormat("9:16"); setPage("Studio vidéo");
    // La caméra ne démarre qu'après un clic explicite sur « Caméra ».
  };

  const chooseStudioVideo = async (eventOrFile) => {
    const file = eventOrFile instanceof File ? eventOrFile : eventOrFile.target?.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("video/")) return notify("Choisis un fichier vidéo.");
    if (file.size > 100 * 1024 * 1024) return notify("La vidéo doit faire 100 Mo maximum dans cette bêta locale.");
    cameraStream?.getTracks?.().forEach((track) => track.stop());
    if (cameraStream) setCameraStream(null);
    if (videoStudioMedia?.url) URL.revokeObjectURL(videoStudioMedia.url);
    let mediaKey = "";
    try { mediaKey = await saveSocialityMedia(file); } catch (error) { console.warn("Stockage média local indisponible", error); }
    setVideoStudioMedia({ url: URL.createObjectURL(file), type: file.type, name: file.name, size: file.size, mediaKey, file });
    setVideoStudioStep(2);
    if(videoStudioExportUrl) URL.revokeObjectURL(videoStudioExportUrl);
    setVideoStudioExportUrl(""); setVideoStudioExportFile(null); setVideoStudioKeyframes([]);
    setVideoStudioDuration(0); setVideoStudioTrimStart(0); setVideoStudioTrimEnd(0);
    if (!mediaKey) notify("Aperçu chargé. Le stockage média persistant n'est pas disponible dans ce navigateur.");
  };

  const startVideoRecording = () => {
    if (!cameraStream) return notify("Active d'abord la caméra.");
    if (typeof MediaRecorder === "undefined") return notify("L'enregistrement vidéo n'est pas pris en charge dans ce navigateur.");
    const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
    try {
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(cameraStream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data?.size) recordedChunksRef.current.push(event.data); };
      recorder.onerror = () => { setIsVideoRecording(false); notify("L'enregistrement a rencontré une erreur."); };
      recorder.onstop = async () => {
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || "video/webm" });
        if (blob.size < 1024) { notify("La vidéo enregistrée est trop courte ou vide."); return; }
        const extension = blob.type.includes("mp4") ? "mp4" : "webm";
        const file = new File([blob], `sociality-${Date.now()}.${extension}`, { type: blob.type });
        await chooseStudioVideo(file);
        cameraStream?.getTracks?.().forEach((track) => track.stop());
        setCameraStream(null);
        setRecordingSeconds(0);
        notify("Vidéo capturée. Tu peux maintenant la monter.");
      };
      recorder.start(250);
      recordingStartedAtRef.current = Date.now();
      setRecordingSeconds(0);
      setIsVideoRecording(true);
    } catch (error) {
      notify(error?.message || "Impossible de démarrer l'enregistrement.");
    }
  };

  const stopVideoRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    setIsVideoRecording(false);
  };

  const flipVideoCamera = async () => {
    if (isVideoRecording) return notify("Arrête l'enregistrement avant de changer de caméra.");
    await startVideoCamera(cameraFacing === "user" ? "environment" : "user");
  };

  const exportStudioVideo = async () => {
    if (!videoStudioMedia?.url) return notify("Ajoute d'abord une vidéo.");
    if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) return notify("L'export vidéo n'est pas pris en charge par ce navigateur.");
    setVideoStudioExporting(true);
    try {
      const video = document.createElement("video");
      video.src = videoStudioMedia.url; video.muted = videoStudioMuted; video.playsInline = true; video.preload = "auto";
      await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(new Error("Lecture source impossible."));});
      const duration = video.duration || videoStudioDuration || 0;
      const start = Math.max(0,Math.min(videoStudioTrimStart,duration));
      const end = Math.max(start+0.2,Math.min(videoStudioTrimEnd||duration,duration));
      if (!duration || end<=start) throw new Error("Les repères de montage sont invalides.");
      const canvas=document.createElement("canvas");
      const exportDimensions = { "9:16": [720, 1280], "1:1": [1080, 1080], "16:9": [1280, 720] };
      [canvas.width, canvas.height] = exportDimensions[videoStudioFormat] || exportDimensions["9:16"];
      const ctx=canvas.getContext("2d"); if(!ctx) throw new Error("Canvas non disponible.");
      const sourceAspect=video.videoWidth/video.videoHeight;
      const targetAspect=canvas.width/canvas.height;
      const coverScale=sourceAspect>targetAspect?canvas.height/video.videoHeight:canvas.width/video.videoWidth;
      const coverWidth=video.videoWidth*coverScale;
      const coverHeight=video.videoHeight*coverScale;
      const stream=canvas.captureStream(30);
      const sourceStream=video.captureStream?.() || video.mozCaptureStream?.();
      if (!videoStudioMuted) sourceStream?.getAudioTracks?.().forEach(track=>stream.addTrack(track));
      let audioContext=null, audioElement=null, audioDestination=null;
      if (videoStudioAudio?.url && (window.AudioContext || window.webkitAudioContext)) {
        const AudioContextClass=window.AudioContext || window.webkitAudioContext;
        audioContext=new AudioContextClass();
        audioElement=new Audio(videoStudioAudio.url); audioElement.loop=true; audioElement.volume=1;
        const audioSource=audioContext.createMediaElementSource(audioElement);
        audioDestination=audioContext.createMediaStreamDestination();
        audioSource.connect(audioDestination);
        audioDestination.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
        await audioContext.resume();
      }
      const mimeType=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
      const recorder=new MediaRecorder(stream,mimeType?{mimeType}:undefined); const chunks=[];
      recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data);};
      const stopped=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=()=>reject(new Error("Erreur pendant l'export vidéo."));});
      await new Promise((resolve,reject)=>{video.onseeked=resolve;video.currentTime=start;setTimeout(()=>{if(video.readyState>=2)resolve();},900);});
      video.playbackRate=Number(videoStudioSpeed)||1;
      const draw=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);ctx.filter=videoStudioFilter||"none";const activeKeyframe=videoStudioKeyframes.filter(k=>Number(k.at)<=video.currentTime).slice(-1)[0];const zoom=activeKeyframe?Number(activeKeyframe.value)||1:1;ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.scale(zoom,zoom);ctx.drawImage(video,-coverWidth/2,-coverHeight/2,coverWidth,coverHeight);ctx.restore();ctx.filter="none";if(videoStudioTitle.trim() && video.currentTime>=videoStudioTextStart && video.currentTime<=(videoStudioTextEnd||end)){const size=Math.max(24,Math.round(canvas.width*.055));ctx.font=`800 ${size}px Arial`;ctx.textAlign="center";ctx.lineWidth=Math.max(3,size*.12);ctx.strokeStyle="rgba(0,0,0,.7)";ctx.fillStyle=videoStudioTextColor;ctx.strokeText(videoStudioTitle,canvas.width/2,canvas.height*.84,canvas.width*.88);ctx.fillText(videoStudioTitle,canvas.width/2,canvas.height*.84,canvas.width*.88);}};
      recorder.start(250);
      let raf=0; const frame=()=>{draw();if(video.currentTime>=end || video.ended){cancelAnimationFrame(raf);if(recorder.state!=="inactive")recorder.stop();video.pause();}else raf=requestAnimationFrame(frame);};
      await video.play(); if(audioElement) await audioElement.play().catch(()=>{}); frame(); await stopped;
      audioElement?.pause(); if(audioContext) await audioContext.close().catch(()=>{});
      stream.getTracks().forEach(track=>track.stop()); sourceStream?.getTracks?.().forEach(track=>track.stop());
      const blob=new Blob(chunks,{type:recorder.mimeType||"video/webm"});
      if(blob.size<1024) throw new Error("L'export est vide. Essaie un autre fichier vidéo.");
      if(videoStudioExportUrl) URL.revokeObjectURL(videoStudioExportUrl);
      setVideoStudioExportFile(blob); setVideoStudioExportUrl(URL.createObjectURL(blob));
      notify(`Export prêt · ${(blob.size/1024/1024).toFixed(1)} Mo.`);
    } catch(error) { notify(error?.message||"L'export a échoué."); }
    finally { setVideoStudioExporting(false); }
  };

  const chooseVideoStudioAudio = async (event) => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("audio/")) return notify("Choisis un fichier audio.");
    if (file.size > 30 * 1024 * 1024) return notify("Piste audio limitée à 30 Mo.");
    try {
      const mediaKey = await saveSocialityMedia(file);
      if (videoStudioAudio?.url) URL.revokeObjectURL(videoStudioAudio.url);
      setVideoStudioAudio({ name: file.name, type: file.type, url: URL.createObjectURL(file), mediaKey, file });
      notify("Piste audio ajoutée et sauvegardée localement.");
    } catch (error) { notify("Impossible de conserver cette piste audio dans le navigateur."); }
  };

  const saveVideoStudioProject = async () => {
    if (!videoStudioMedia) return notify("Importe une vidéo avant de sauvegarder le projet.");
    try {
      let videoMediaKey = videoStudioMedia.mediaKey;
      if (!videoMediaKey && videoStudioMedia.file) videoMediaKey = await saveSocialityMedia(videoStudioMedia.file);
      if (!videoMediaKey) throw new Error("Le fichier source n'a pas pu être conservé dans le stockage local.");
      let audioMediaKey = videoStudioAudio?.mediaKey || "";
      if (!audioMediaKey && videoStudioAudio?.file) audioMediaKey = await saveSocialityMedia(videoStudioAudio.file);
      const project = {
        id: `video-project-${Date.now()}`, name: videoStudioProjectName.trim() || "Mon montage",
        videoMediaKey, videoName: videoStudioMedia.name, videoType: videoStudioMedia.type, videoSize: videoStudioMedia.size,
        format: videoStudioFormat,
        audioMediaKey, audioName: videoStudioAudio?.name || "", audioType: videoStudioAudio?.type || "",
        caption: videoStudioCaption, category: videoStudioCategory, audience: videoStudioAudience,
        filter: videoStudioFilter, music: videoStudioMusic, speed: videoStudioSpeed, muted: videoStudioMuted,
        comments: videoStudioComments, duration: videoStudioDuration, trimStart: videoStudioTrimStart, trimEnd: videoStudioTrimEnd,
        title: videoStudioTitle, titleColor: videoStudioTextColor, textStart: videoStudioTextStart, textEnd: videoStudioTextEnd,
        keyframes: videoStudioKeyframes, updatedAt: Date.now(),
      };
      setSavedVideoProjects(current => [project, ...current.filter(item => item.name !== project.name)].slice(0, 30));
      notify("Projet vidéo sauvegardé sur cet appareil.");
    } catch (error) { notify(error?.message || "Impossible de sauvegarder le projet."); }
  };

  const loadVideoStudioProject = async (project) => {
    try {
      const videoUrl = await restoreSocialityMedia(project.videoMediaKey);
      if (!videoUrl) throw new Error("Le fichier vidéo source de ce projet est introuvable dans le stockage local.");
      const audioUrl = project.audioMediaKey ? await restoreSocialityMedia(project.audioMediaKey) : "";
      if (videoStudioMedia?.url) URL.revokeObjectURL(videoStudioMedia.url);
      if (videoStudioAudio?.url) URL.revokeObjectURL(videoStudioAudio.url);
      setVideoStudioMedia({ url: videoUrl, mediaKey: project.videoMediaKey, name: project.videoName, type: project.videoType, size: project.videoSize || 0 });
      setVideoStudioFormat(["9:16", "1:1", "16:9"].includes(project.format) ? project.format : "9:16");
      setVideoStudioStep(2);
      setVideoStudioAudio(audioUrl ? { url: audioUrl, mediaKey: project.audioMediaKey, name: project.audioName, type: project.audioType } : null);
      setVideoStudioProjectName(project.name || "Mon montage"); setVideoStudioCaption(project.caption || "");
      setVideoStudioCategory(project.category || "Créativité"); setVideoStudioAudience(project.audience || "Public");
      setVideoStudioFilter(project.filter || "none"); setVideoStudioMusic(project.music || "Son original");
      setVideoStudioSpeed(project.speed || "1"); setVideoStudioMuted(!!project.muted); setVideoStudioComments(project.comments !== false);
      setVideoStudioDuration(project.duration || 0); setVideoStudioTrimStart(project.trimStart || 0); setVideoStudioTrimEnd(project.trimEnd || 0);
      setVideoStudioTitle(project.title || ""); setVideoStudioTextColor(project.titleColor || "#ffffff");
      setVideoStudioTextStart(project.textStart || 0); setVideoStudioTextEnd(project.textEnd || 0); setVideoStudioKeyframes(project.keyframes || []);
      setVideoStudioExportUrl(""); setVideoStudioExportFile(null); setPage("Studio vidéo");
      notify(`Projet « ${project.name} » rechargé.`);
    } catch (error) { notify(error?.message || "Impossible de recharger ce projet."); }
  };

  const publishVideoReel = async () => {
    if (!videoStudioMedia) return notify("Ajoute une vidéo avant de préparer ton Réel.");
    if (!requireAccount()) return;
    notify("Ton montage reste dans le Studio sur cet appareil. Le stockage et la publication vidéo partagés ne sont pas encore connectés au serveur : aucun Réel fantôme ne sera publié.");
  };

  const publishNote = () => {
    const text = noteDraft.trim();
    if (!text) return notify("Écris une petite note avant de publier.");
    if (text.length > 60) return notify("Ta note doit contenir 60 caractères maximum.");
    setNotes((current) => [{ id: `note-${Date.now()}`, personId: "me", text, createdAt: Date.now() }, ...current.filter((note) => note.personId !== "me")]);
    setNoteDraft(""); setModal(""); notify("Ta note privée est enregistrée sur cet appareil ; elle n’est pas encore partagée avec les autres membres.");
  };

  const toggleLike = async (post) => {
    if (!post?.id || !requireAccount()) return;
    if (!post.serverBacked) {
      const active = !(liked[post.id] || post.likedByMe);
      setLiked((current) => ({ ...current, [post.id]: active }));
      const localReaction = (item) => canonicalPostId(item) === canonicalPostId(post) ? { ...item, likedByMe: active, likes: Math.max(0, Number(item.likes || 0) + (active ? 1 : -1)) } : item;
      setPosts((current) => current.map(localReaction));
      setDiscoverData((current) => ({ ...current, posts: current.posts.map(localReaction) }));
      setProfilePostDetail((current) => current && current.id === post.id ? localReaction(current) : current);
      if (active) recordPostSignal(post, 0.6);
      notify("Réaction enregistrée sur cet appareil pour ce contenu local.");
      return;
    }
    const postId = canonicalPostId(post);
    try {
      const result = await socialityRequest(`/api/posts/${encodeURIComponent(postId)}/reaction`, {
        method: "POST", body: { reaction: "like" },
      });
      const active = result.active === true;
      setLiked((current) => ({ ...current, [post.id]: active }));
      const countDelta = Number.isFinite(Number(result.countDelta))
        ? Number(result.countDelta)
        : (result.countChanged ? (active ? 1 : -1) : 0);
      const applyReaction = (item) => canonicalPostId(item) === postId
        ? { ...item, likedByMe: active, myReaction: result.reaction || null, likes: Math.max(0, Number(item.likes || 0) + countDelta) }
        : item;
      setPosts((current) => current.map(applyReaction));
      setDiscoverData((current) => ({ ...current, posts: current.posts.map(applyReaction) }));
      setProfilePostDetail((current) => current && current.id === post.id ? applyReaction(current) : current);
    } catch (error) {
      if (!(await reconcileMissingPost(post, error))) notify(error?.message || "La réaction n'a pas été enregistrée sur le serveur.");
    }
  };

  const toggleSave = async (post) => {
    if (!post?.id) return;
    if (!post.serverBacked) {
      const next = !saved[post.id];
      setSaved((current) => ({ ...current, [post.id]: next }));
      if (next) recordPostSignal(post, 0.95);
      notify(next ? "Enregistrée sur cet appareil uniquement." : "Retirée des favoris locaux.");
      return;
    }
    if (!requireAccount()) return;
    const postId = canonicalPostId(post);
    if (!postId) return notify("Identifiant de publication invalide. Actualise le fil.");
    try {
      const result = await socialityRequest(`/api/posts/${encodeURIComponent(postId)}/save`, { method: "POST", body: {} });
      setSaved((current) => ({ ...current, [post.id]: result.saved === true }));
      const applySaved = (item) => canonicalPostId(item) === postId ? { ...item, savedByMe: result.saved === true } : item;
      setPosts((current) => current.map(applySaved));
      setDiscoverData((current) => ({ ...current, posts: current.posts.map(applySaved) }));
      setReelServerPosts((current) => current.map(applySaved));
      if (result.saved) recordPostSignal(post, 0.95);
      notify(result.saved ? "Publication enregistrée dans tes favoris." : "Publication retirée de tes favoris.");
    } catch (error) {
      if (!(await reconcileMissingPost(post, error))) notify(error?.message || "Impossible de modifier tes favoris.");
    }
  };

  const toggleFollow = async (person) => {
    if (!requireAccount()) return;
    const username = String(person?.username || person?.handle || "").replace(/^@/, "").trim().toLowerCase();
    if (!username) return notify("Ce compte ne possède pas de pseudo serveur exploitable.");
    const currentlyFollowing = isFollowingAccount(person);
    const requestPending = isFollowRequestPending(person);
    try {
      const result = await socialityRequest("/api/follows", {
        method: "POST", body: { username, action: currentlyFollowing || requestPending ? "unfollow" : "follow" },
      });
      const nextFollowing = result.following === true;
      const nextPending = result.pending === true;
      const keys = [person?.id, person?.name, person?.username, person?.handle].filter(Boolean);
      setFollowing((current) => {
        const next = { ...current };
        for (const key of keys) { if (nextFollowing) next[key] = true; else delete next[key]; }
        return next;
      });
      setPendingFollowing((current) => {
        const next = { ...current };
        for (const key of keys) { if (nextPending) next[key] = true; else delete next[key]; }
        return next;
      });
      // Reflect the confirmed mutation immediately. A later GET refresh is best-effort:
      // it must not turn a successful server-side follow into a false failure toast.
      setFollowingAccounts((current) => {
        const targetId = String(person?.id || "");
        const filtered = current.filter((item) => String(item.id) !== targetId && item.username !== username);
        return nextFollowing ? [...filtered, { ...person, id: targetId || person?.id, username, name: person?.name || username, serverBacked: true }] : filtered;
      });
      try { await refreshServerRelationships(); }
      catch (refreshError) { setFollowsLoadError(refreshError?.message || "Les listes seront actualisées dès que le serveur répondra."); console.warn("SOCIALITY_FOLLOW_REFRESH_DEFERRED", refreshError?.code || refreshError?.status || "network"); }
      notify(nextPending ? `Demande envoyée à ${person?.name || `@${username}`}.` : nextFollowing ? `Tu suis maintenant ${person?.name || `@${username}`}.` : requestPending ? "Demande d'abonnement annulée." : `Tu ne suis plus ${person?.name || `@${username}`}.`);
    } catch (error) {
      notify(error?.message || "L'abonnement n'a pas été enregistré.");
    }
  };

  const loadServerPrivacy = async () => {
    if (serverAuthStatus !== "authenticated") return;
    setServerPrivacyLoading(true);
    setServerPrivacyError("");
    try {
      const [profileResult, messagingResult] = await Promise.all([
        socialityRequest("/api/privacy/profile-fields", { method: "GET" }),
        socialityRequest("/api/privacy/messaging", { method: "GET" }),
      ]);
      if (profileResult.fields && typeof profileResult.fields === "object") setProfilePrivacyFields((current) => ({ ...current, ...profileResult.fields }));
      if (["everyone", "followers", "friends", "nobody"].includes(messagingResult.allowFrom)) setMessagingAllowFrom(messagingResult.allowFrom);
    } catch (error) {
      setServerPrivacyError(error?.message || "Les règles serveur n'ont pas pu être chargées.");
    } finally { setServerPrivacyLoading(false); }
  };

  const saveProfilePrivacyField = async (field, visibility) => {
    if (!requireAccount()) return;
    setServerPrivacySaving(field);
    try {
      const result = await socialityRequest("/api/privacy/profile-fields", { method: "PATCH", body: { fields: { [field]: visibility } } });
      setProfilePrivacyFields((current) => ({ ...current, ...(result.fields || {}), [field]: visibility }));
      notify("Confidentialité enregistrée sur le serveur.");
    } catch (error) { notify(error?.message || "Impossible d'enregistrer cette règle."); }
    finally { setServerPrivacySaving(""); }
  };

  const saveAccountPrivacy = async (isPrivate) => {
    if (!requireAccount() || serverPrivacySaving === "account") return;
    setServerPrivacySaving("account");
    try {
      const result = await socialityRequest("/api/profile", { method: "PATCH", body: { isPrivate: isPrivate === true } });
      const next = mapServerUser(result.user);
      if (!next) throw new Error("Le serveur n'a pas confirmé le changement de confidentialité.");
      updateCurrentProfile(next);
      setPrivacySettings((current) => ({ ...current, privateAccount: next.isPrivate === true }));
      notify(next.isPrivate ? "Profil privé activé. Les demandes d'abonnement doivent être acceptées." : "Profil public activé.");
    } catch (error) {
      notify(error?.message || "Le réglage de confidentialité n'a pas été enregistré.");
    } finally { setServerPrivacySaving(""); }
  };

  const loadFollowRequests = async () => {
    if (serverAuthStatus !== "authenticated") return;
    setFollowRequestsLoading(true);
    try {
      const result = await socialityRequest("/api/follow-requests", { method: "GET" });
      setFollowRequests(Array.isArray(result.requests) ? result.requests : []);
    } catch (error) {
      notify(error?.message || "Les demandes d'abonnement ne peuvent pas être chargées.");
    } finally { setFollowRequestsLoading(false); }
  };

  const respondToFollowRequest = async (requestId, action) => {
    if (!requestId || followRequestAction) return;
    setFollowRequestAction(requestId);
    try {
      await socialityRequest("/api/follow-requests", { method: "POST", body: { requestId, action } });
      setFollowRequests((current) => current.filter((item) => item.id !== requestId));
      await refreshServerRelationships();
      notify(action === "accept" ? "Demande d'abonnement acceptée." : "Demande refusée.");
    } catch (error) {
      notify(error?.message || "Impossible de traiter la demande.");
    } finally { setFollowRequestAction(""); }
  };

  const saveMessagingPrivacy = async (allowFrom) => {
    if (!requireAccount()) return;
    setServerPrivacySaving("messaging");
    try {
      const result = await socialityRequest("/api/privacy/messaging", { method: "PATCH", body: { allowFrom } });
      setMessagingAllowFrom(result.allowFrom || allowFrom);
      setPrivacySettings((current) => ({ ...current, allowMessages: allowFrom !== "nobody" }));
      notify("Préférence de messagerie enregistrée.");
    } catch (error) { notify(error?.message || "Impossible d'enregistrer la préférence de messagerie."); }
    finally { setServerPrivacySaving(""); }
  };

  const loadPremiumServerData = async () => {
    if (serverAuthStatus !== "authenticated") return;
    setPremiumServerLoading(true); setPremiumServerError(""); setPremiumServerErrorCode("");
    try { setPremiumServerData(await socialityRequest("/api/premium", { method: "GET" })); }
    catch (error) { setPremiumServerData(null); setPremiumServerError(error?.message || "Les offres Premium ne sont pas disponibles."); setPremiumServerErrorCode(error?.code || ""); }
    finally { setPremiumServerLoading(false); }
  };

  const loadAdCampaigns = async () => {
    if (serverAuthStatus !== "authenticated") return;
    setAdCampaignLoading(true); setAdCampaignError("");
    try { const result = await socialityRequest("/api/ads/campaigns", { method: "GET" }); setAdCampaigns(Array.isArray(result.campaigns) ? result.campaigns : []); }
    catch (error) { setAdCampaignError(error?.message || "Les campagnes ne sont pas disponibles."); }
    finally { setAdCampaignLoading(false); }
  };

  const createAdCampaignDraft = async (event) => {
    event?.preventDefault();
    if (!requireAccount()) return;
    setAdCampaignSaving(true);
    try {
      const result = await socialityRequest("/api/ads/campaigns", { method: "POST", body: adCampaignDraft });
      if (result.campaign) setAdCampaigns((current) => [result.campaign, ...current]);
      setAdCampaignDraft({ name: "", objective: "visibility", budgetMinor: 0, currency: "XAF" });
      notify("Brouillon publicitaire enregistré. Aucune diffusion ni facturation n'est activée.");
    } catch (error) { notify(error?.message || "Le brouillon de campagne n'a pas été enregistré."); }
    finally { setAdCampaignSaving(false); }
  };

  const submitAdCampaignReview = async (campaign) => {
    try {
      const result = await socialityRequest(`/api/ads/campaigns/${encodeURIComponent(campaign.id)}`, { method: "PATCH", body: { action: "submit_for_review" } });
      if (result.campaign) setAdCampaigns((current) => current.map((item) => item.id === campaign.id ? { ...item, ...result.campaign } : item));
      notify("Campagne envoyée pour examen. Elle ne sera pas diffusée automatiquement.");
    } catch (error) { notify(error?.message || "Impossible de soumettre la campagne."); }
  };

  useEffect(() => {
    if (page === "Sécurité" && serverAuthStatus === "authenticated") void loadServerPrivacy();
  }, [page, serverAuthStatus, serverUserId]);
  useEffect(() => {
    if (page === "Sociality Premium" && serverAuthStatus === "authenticated") void loadPremiumServerData();
  }, [page, serverAuthStatus, serverUserId]);
  useEffect(() => {
    if (page === "Publicité" && serverAuthStatus === "authenticated") void loadAdCampaigns();
  }, [page, serverAuthStatus, serverUserId]);

  const publishComment = async (post) => {
    if (!post?.id || !requireAccount()) return;
    const text = commentDraft[post.id]?.trim();
    if (!text) return;
    if (!post.serverBacked) {
      const localComment = { id: `local-comment-${Date.now()}`, author: profile.nickname || profile.name || "Moi", username: profile.username || "", avatar: profile.avatar || "", text, createdAt: new Date().toISOString(), replies: [], serverBacked: false };
      setComments((current) => ({ ...current, [post.id]: [...(current[post.id] || []), localComment] }));
      setCommentsLoaded((current) => ({ ...current, [post.id]: true }));
      setCommentDraft((current) => ({ ...current, [post.id]: "" }));
      const localCount = (item) => canonicalPostId(item) === canonicalPostId(post) ? { ...item, comments: Number(item.comments || 0) + 1 } : item;
      setPosts((current) => current.map(localCount));
      setDiscoverData((current) => ({ ...current, posts: current.posts.map(localCount) }));
      notify("Commentaire conservé localement. Ce contenu n'est pas encore relié au serveur.");
      return;
    }
    const postId = canonicalPostId(post);
    try {
      await socialityRequest(`/api/posts/${encodeURIComponent(postId)}/comments`, {
        method: "POST", body: { content: text },
      });
      setCommentDraft((current) => ({ ...current, [post.id]: "" }));
      const addCommentCount = (item) => canonicalPostId(item) === postId ? { ...item, comments: Number(item.comments || 0) + 1 } : item;
      setPosts((current) => current.map(addCommentCount));
      setDiscoverData((current) => ({ ...current, posts: current.posts.map(addCommentCount) }));
      setProfilePostDetail((current) => current && current.id === post.id ? addCommentCount(current) : current);
      await loadPostComments(post.id, true);
      notify("Commentaire publié.");
    } catch (error) {
      if (!(await reconcileMissingPost(post, error))) notify(error?.message || "Le commentaire n'a pas été enregistré. Ton texte est conservé.");
    }
  };

  const sharePost = async (post) => {
    const postId = canonicalPostId(post);
    const shareText = `Publication de ${post.author?.name || "SOCIALITY"} sur SOCIALITY`;
    let target = "copy_link";
    try {
      if (navigator.share) {
        await navigator.share({ title: "SOCIALITY", text: shareText, url: window.location.href });
        target = "native_share";
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
        notify("Lien copié dans le presse-papiers.");
      } else {
        notify("Le partage n'est pas pris en charge par ce navigateur.");
        return;
      }
      if (post?.serverBacked && serverAuthStatus === "authenticated") {
        try {
          const savedShare = await socialityRequest(`/api/posts/${encodeURIComponent(postId)}/share`, { method: "POST", body: { target } });
          const applyShares = (item) => canonicalPostId(item) === postId ? { ...item, shares: Number(savedShare.shares || 0) } : item;
          setPosts((current) => current.map(applyShares));
          setDiscoverData((current) => ({ ...current, posts: current.posts.map(applyShares) }));
          setReelServerPosts((current) => current.map(applyShares));
        } catch (error) { if (!(await reconcileMissingPost(post, error))) notify(`Lien partagé, mais le compteur n'a pas été enregistré : ${error?.message || "erreur serveur"}`); }
      }
    } catch (error) {
      if (error?.name !== "AbortError") notify("Le partage n'a pas pu être ouvert.");
    }
  };

  const sendMessage = async (event) => {
    event?.preventDefault();
    if (!requireAccount()) return;
    const text = messageDraft.trim();
    if (!text || !activeChat) return;
    if (messageAttachment) return notify("Les pièces jointes ne sont pas encore prises en charge par l'API de messagerie. Aucun fichier ne sera marqué comme envoyé.");
    if (editingMessage) return notify("La modification de messages n'est pas encore prise en charge côté serveur.");
    try {
      const result = await socialityRequest(`/api/conversations/${encodeURIComponent(activeChat)}/messages`, { method: "POST", body: { content: text } });
      const message = mapServerMessage(result.message || {}, serverUserId);
      setChatMessages((current) => ({ ...current, [activeChat]: [...(current[activeChat] || []), message] }));
      setChatContacts((current) => current.map((conversation) => String(conversation.id) === String(activeChat)
        ? { ...conversation, lastMessage: message.text, lastMessageAt: message.sentAt }
        : conversation));
      setUnread((current) => ({ ...current, [activeChat]: 0 }));
      setMessageDraft(""); setMessageAttachment(null); setReplyingToMessage(null);
      if (result.requestAccepted) {
        notify("Demande acceptée : la conversation est maintenant ouverte.");
        void refreshMessageRequests();
      }
    } catch (error) {
      notify(error?.message || "Message non envoyé. Le texte reste dans le champ.");
    }
  };

  const refreshMessageRequests = async () => {
    const result = await socialityRequest("/api/message-requests", { method: "GET" });
    const items = Array.isArray(result.requests) ? result.requests : [];
    setMessageRequests(items);
    return items;
  };

  const openMessageRequests = async () => {
    setMessageRequestsLoading(true);
    setModal("message-requests");
    try { await refreshMessageRequests(); }
    catch (error) { notify(error?.message || "Demandes de messages indisponibles."); }
    finally { setMessageRequestsLoading(false); }
  };

  const handleMessageRequestAction = async (requestItem, action) => {
    if (!requestItem?.id || !["accept", "refuse", "ignore", "block", "report"].includes(action)) return;
    try {
      await socialityRequest(`/api/message-requests/${encodeURIComponent(requestItem.id)}`, {
        method: "PATCH", body: { action, reason: action === "report" ? "Demande de message signalée depuis SOCIALITY." : undefined },
      });
      await refreshMessageRequests();
      if (action === "accept") {
        const refreshed = await socialityRequest("/api/conversations", { method: "GET" });
        const conversations = (Array.isArray(refreshed.conversations) ? refreshed.conversations : []).map(mapServerConversation);
        setChatContacts(conversations);
        setActiveChat(String(requestItem.conversationId));
        setMobileChatOpen(true);
        setModal("");
        setPage("Messages");
        notify("Demande acceptée. Tu peux maintenant discuter normalement.");
      } else if (action === "report") {
        notify("Demande signalée.");
      } else {
        notify(action === "block" ? "Compte bloqué et demande fermée." : action === "refuse" ? "Demande refusée." : "Demande ignorée.");
      }
    } catch (error) { notify(error?.message || "Cette action n'a pas pu être enregistrée."); }
  };


  const updatePostDownloadPermissions = async (post, changes) => {
    if (!post?.id || !post.own) return;
    const downloadAllowed = changes.downloadAllowed ?? post.downloadAllowed === true;
    const premiumNoWatermarkAllowed = changes.premiumNoWatermarkAllowed ?? post.premiumNoWatermarkAllowed === true;
    try {
      const result = await socialityRequest(`/api/posts/${encodeURIComponent(canonicalPostId(post))}/download-permissions`, {
        method: "PATCH", body: { downloadAllowed, premiumNoWatermarkAllowed },
      });
      setPosts((current) => current.map((item) => String(item.id) === String(post.id) ? { ...item, downloadAllowed: result.permissions.download_allowed, premiumNoWatermarkAllowed: result.permissions.premium_no_watermark_allowed } : item));
      notify("Les autorisations de téléchargement ont été enregistrées.");
    } catch (error) { notify(error?.message || "Les autorisations n'ont pas pu être modifiées."); }
    setOpenPostMenu(null);
  };

  const downloadPostVideo = async (post) => {
    if (!requireAccount() || !post?.serverBacked || exportingPostId) return;
    const media = (post.mediaItems || []).find((item) => item.kind === "video" || String(item.mimeType || item.type || "").startsWith("video/"));
    if (!media?.id) return notify("Aucun fichier vidéo exportable n'est associé à cette publication.");
    setExportingPostId(String(post.id));
    try {
      const created = await socialityRequest(`/api/posts/${encodeURIComponent(canonicalPostId(post))}/export`, { method: "POST", body: { mediaId: media.id } });
      let job = created.job;
      for (let attempt = 0; attempt < 45; attempt += 1) {
        if (job?.status === "completed" && job.downloadUrl) {
          const link = document.createElement("a");
          link.href = job.downloadUrl;
          link.download = `sociality-${post.id}.mp4`;
          link.rel = "noopener";
          document.body.appendChild(link); link.click(); link.remove();
          notify(job.watermark ? "Vidéo exportée avec le filigrane SOCIALITY." : "Vidéo exportée sans filigrane, avec l'autorisation du créateur.");
          return;
        }
        if (job?.status === "failed" || job?.status === "cancelled") throw new Error(job.error_message || "Le traitement de l'export a échoué.");
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        const status = await socialityRequest(`/api/media-exports/${encodeURIComponent(job.id)}`, { method: "GET" });
        job = status.job;
      }
      notify("L'export est toujours en cours. Tu peux réessayer depuis la publication un peu plus tard.");
    } catch (error) { notify(error?.message || "Le téléchargement n'a pas pu être préparé."); }
    finally { setExportingPostId(""); }
  };

  const startConversation = async (person) => {
    if (!requireAccount()) return;

    const username = String(person?.username || person?.handle || "").replace(/^@/, "").trim().toLowerCase();
    const directConversationId = String(person?.conversationId || "").trim();

    // Always leave Discover immediately. The network request must not decide navigation.
    setUniverseMenuOpen(false);
    setProfileMenuOpen(false);
    setNotificationsOpen(false);
    setModal("");
    setMessageSearch("");
    setMessagesTab("Tout");
    setMessagesLoadError("");
    setActiveChat("");
    setMobileChatOpen(true);
    setMessagesLoadError("Ouverture de la conversation…");
    setPage("Messages");

    if (directConversationId) {
      const directContact = {
        id: directConversationId, conversationId: directConversationId,
        userId: String(person?.id || ""), username,
        name: person?.name || person?.displayName || username || "Conversation",
        handle: person?.handle || (username ? `@${username}` : ""),
        avatar: person?.avatar || person?.avatarUrl || "", description: "", visibility: "Privé",
        group: false, members: 2, memberIds: [String(person?.id || "")],
        memberProfiles: person?.id ? [{ id: String(person.id), userId: String(person.id), username, name: person?.name || username, avatar: person?.avatar || "", serverBacked: true }] : [],
        lastMessage: "", lastMessageAt: null, serverBacked: true,
      };
      setChatContacts((current) => [directContact, ...current.filter((item) => String(item.id) !== directConversationId)]);
      setActiveChat(directConversationId);
      setMessagesLoadError("");
      setMobileChatOpen(true);
      return;
    }

    if (!username) {
      const message = "Ce profil ne possède pas de pseudo serveur pour ouvrir une conversation.";
      setMobileChatOpen(false);
      setMessagesLoadError(message);
      notify(message);
      return;
    }

    const existingConversation = chatContacts.find((item) => {
      const existingUsername = String(item.username || item.handle || "").replace(/^@/, "").trim().toLowerCase();
      return existingUsername === username || String(item.userId || "") === String(person?.id || "");
    });
    if (existingConversation?.id) {
      setActiveChat(String(existingConversation.id));
      setMessagesLoadError("");
      setMobileChatOpen(true);
      return;
    }

    try {
      const result = await socialityRequest("/api/conversations", { method: "POST", body: { username } });
      const conversationId = String(result.conversationId || result.conversation?.id || result.id || "");
      if (!conversationId) throw new Error("Le serveur n'a pas retourné d'identifiant de conversation.");
      const fallbackConversation = {
        id: conversationId, conversationId, userId: String(person?.id || ""), username,
        name: person?.name || person?.displayName || username,
        handle: person?.handle || `@${username}`, avatar: person?.avatar || person?.avatarUrl || "",
        description: "", visibility: "Privé", group: false, members: 2, memberIds: [String(person?.id || "")],
        memberProfiles: person?.id ? [{ id: String(person.id), userId: String(person.id), username, name: person?.name || username, handle: `@${username}`, avatar: person?.avatar || "", serverBacked: true }] : [],
        lastMessage: "", lastMessageAt: null, serverBacked: true, requiresRequest: result.requiresRequest === true,
      };
      setChatContacts((current) => [fallbackConversation, ...current.filter((item) => String(item.id) !== conversationId)]);
      setActiveChat(conversationId);
      setMessagesLoadError("");
      setMobileChatOpen(true);
      // Inbox refresh is secondary; the selected conversation is already open.
      void socialityRequest("/api/conversations", { method: "GET" }).then((refreshed) => {
        const conversations = (Array.isArray(refreshed.conversations) ? refreshed.conversations : []).map(mapServerConversation);
        setChatContacts((current) => {
          const fallback = current.find((item) => String(item.id) === conversationId) || fallbackConversation;
          return [fallback, ...conversations.filter((item) => String(item.id) !== conversationId)];
        });
      }).catch((refreshError) => console.warn("SOCIALITY_CONVERSATION_LIST_REFRESH_DEFERRED", refreshError?.code || refreshError?.status || "network"));
      if (result.requiresRequest) notify("Demande envoyée. Tu peux envoyer jusqu'à trois messages en attendant une réponse.");
    } catch (error) {
      const message = error?.message || "Impossible d'ouvrir cette conversation.";
      setMessagesLoadError(message);
      setMobileChatOpen(false);
      notify(message);
    }
  };

  const updateCurrentProfile = (nextProfile) => {
    setProfile(nextProfile);
    setPosts((current) => current.map((post) => post.own || post.author?.id === "me" ? { ...post, author: { ...post.author, ...nextProfile } } : post));
    setStories((current) => current.map((story) => story.handle === profile.handle || story.id === "me" ? { ...story, ...nextProfile } : story));
    setStoryArchive((current) => current.map((story) => story.handle === profile.handle ? { ...story, ...nextProfile } : story));
    setHighlights((current) => current.map((item) => item.story?.handle === profile.handle ? { ...item, story: { ...item.story, ...nextProfile } } : item));
  };

  const saveProfileAppearance = async () => {
    if (!requireAccount()) return;
    try {
      const result = await socialityRequest("/api/profile", {
        method: "PATCH",
        body: { profileCustomization: profileAppearance },
      });
      const savedAppearance = result.user?.profileCustomization || profileAppearance;
      setProfileAppearance(savedAppearance);
      setModal("");
      notify("Présentation du profil publiée sur ton compte SOCIALITY.");
    } catch (error) {
      notify(error?.message || "La présentation du profil n'a pas pu être publiée. Vérifie la migration V27.");
    }
  };

  const saveProfile = async () => {
    if (!requireAccount()) return;
    const username = String(profileDraft.handle || "").replace(/^@/, "").trim().toLowerCase();
    const profileLinks = normalizeProfileLinksText(profileDraft.links)
      .split("\n")
      .map((url) => url.trim())
      .filter(Boolean)
      .filter((url, index, list) => list.indexOf(url) === index)
      .slice(0, 5)
      .map((url, index) => ({ label: `Lien ${index + 1}`, url }));
    try {
      const result = await socialityRequest("/api/profile", { method: "PATCH", body: {
        displayName: String(profileDraft.nickname || profileDraft.name || "").trim(),
        username,
        bio: String(profileDraft.bio || "").trim(),
        accountType: profileDraft.accountType || "personal",
        isPrivate: profileDraft.isPrivate === true,
        profileLinks,
      }});
      const nextProfile = mapServerUser(result.user);
      if (!nextProfile) throw new Error("Le serveur n'a pas confirmé le profil.");
      updateCurrentProfile({ ...nextProfile, avatar: nextProfile.avatar || profile.avatar || "", bannerUrl: result.user?.bannerUrl || profileBanner, profileLinks: Array.isArray(result.user?.profileLinks) ? result.user.profileLinks : profile.profileLinks || [] });
      setProfileDraft({ name: nextProfile.name, handle: nextProfile.handle, nickname: "", bio: nextProfile.bio || "", accountType: nextProfile.accountType || "personal", isPrivate: nextProfile.isPrivate === true, links: profileLinksToDraft(result.user?.profileLinks) });
      setModal("");
      notify("Profil et liens enregistrés sur le serveur SOCIALITY.");
    } catch (error) {
      notify(error?.message || "Le profil n'a pas été enregistré. Vérifie le pseudo, les liens HTTPS et réessaie.");
    }
  };

  const handleProfileImageSelect = async (event, kind) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const extension = String(file.name || "").toLowerCase().split(".").pop();
    const extensionType = ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" })[extension] || "";
    const declaredType = ["image/jpeg", "image/png", "image/webp"].includes(file.type) ? file.type : extensionType;
    if (!declaredType) {
      notify("Formats acceptés : JPG, PNG et WebP. Les fichiers HEIC doivent être convertis en JPG.");
      return;
    }
    const limit = kind === "avatar" ? 4.7 : 5;
    if (file.size < 16 || file.size > limit * 1024 * 1024) {
      notify(`Image trop volumineuse : ${limit} Mo maximum.`);
      return;
    }
    if (!requireAccount()) return;
    if (profileMediaUploading) return;
    setProfileMediaUploading(kind);
    try {
      const form = new FormData();
      form.append("kind", kind);
      const normalized = file.type === declaredType ? file : new File([file], file.name || `sociality-profile-${kind}`, { type: declaredType });
      form.append("file", normalized, normalized.name || `sociality-profile-${kind}`);
      const uploaded = await socialityRequest("/api/profile/media", { method: "POST", body: form });
      if (!uploaded?.url || !uploaded?.mediaId) throw new Error("Le serveur n'a pas confirmé le stockage de l'image.");
      // Read back the account profile after the write so the UI reflects the database source of truth.
      // The upload response itself is the authoritative confirmation. A secondary
      // profile read may fail temporarily (for example while an older schema is
      // being migrated); do not hide an already stored image because of that read.
      let remoteProfile = {};
      try {
        const refreshed = await socialityRequest("/api/profile", { method: "GET" });
        remoteProfile = refreshed?.user || {};
      } catch (readError) {
        console.warn("SOCIALITY_PROFILE_MEDIA_READBACK_FAILED", readError?.status || "network");
      }
      const mapped = mapServerUser(remoteProfile);
      if (kind === "avatar") {
        const avatarUrl = mapped?.avatar || uploaded.url;
        updateCurrentProfile({ ...profile, ...(mapped || {}), avatar: avatarUrl, avatarUrl, avatarMediaKey: "" });
      } else {
        const bannerUrl = remoteProfile.bannerUrl || uploaded.url;
        setProfileBanner(bannerUrl);
        setProfileBannerMediaKey("");
        setProfile((current) => ({ ...current, ...(mapped || {}), bannerUrl }));
      }
      notify(kind === "avatar" ? "Photo de profil enregistrée sur le serveur." : "Bannière enregistrée sur le serveur.");
    } catch (error) {
      notify(error?.message || "L'image n'a pas pu être enregistrée. Vérifie que la migration consolidée V35 est appliquée dans Neon.");
    } finally {
      setProfileMediaUploading("");
    }
  };

  const removeProfileMedia = async (kind) => {
    if (!requireAccount()) return;
    try {
      await socialityRequest(`/api/profile/media?kind=${encodeURIComponent(kind)}`, { method: "DELETE" });
      if (kind === "avatar") {
        updateCurrentProfile({ ...profile, avatar: "", avatarUrl: "", avatarMediaKey: "" });
      } else {
        setProfileBanner("");
        setProfileBannerMediaKey("");
        setProfile((current) => ({ ...current, bannerUrl: "" }));
      }
      notify(kind === "avatar" ? "Photo de profil supprimée du serveur." : "Bannière supprimée du serveur.");
    } catch (error) {
      notify(error?.message || "Suppression du média impossible.");
    }
  };

  const resolveAccount = (id) => {
    if (id === "me") return profile;
    return chatContacts.find((person) => person.id === id) || null;
  };
  const isFollowingAccount = (person) => !!(
    following[person?.name] || following[person?.id] || following[person?.username] || following[person?.handle]
  );
  const isFollowRequestPending = (person) => !!(
    pendingFollowing[person?.name] || pendingFollowing[person?.id] || pendingFollowing[person?.username] || pendingFollowing[person?.handle]
  );
  const getAccountPosts = (person) => {
    if (person && profileViewUser && String(person.id) === String(profileViewUser.id) && Array.isArray(profileViewPosts)) {
      return profileViewPosts;
    }
    return posts.filter((post) => {
      const author = post.author || {};
      if (person?.id === "me" || String(person?.id) === String(serverUserId)) return !!post.own || author.id === serverUserId || author.handle === profile.handle;
      return author.id === person?.id || (!!person?.handle && author.handle === person.handle);
    }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  };
  const getAccountLikes = (person) => getAccountPosts(person).reduce((sum, post) => sum + Number(post.likes || 0), 0);
  const getAccountFollowers = (person) => {
    if (!person) return [];
    if (String(person.id) === String(serverUserId)) return followersAccounts;
    return Array.isArray(person.followers) ? person.followers : [];
  };
  const getAccountFollowing = (person) => {
    if (!person) return [];
    if (String(person.id) === String(serverUserId)) return followingAccounts;
    return Array.isArray(person.following) ? person.following : [];
  };
  const openAccount = async (person) => {
    if (!person) return;
    const requestId = ++profileViewRequestRef.current;
    if (person.group) { setGroupInfoTarget(person); setModal("group-info"); return; }
    const isOwn = person.id === "me" || String(person.id) === String(serverUserId);
    const account = isOwn ? profile : person;
    setProfileViewUser(account);
    setProfileViewPosts(isOwn ? posts.filter((post) => post.own) : []);
    setProfileViewHighlights(isOwn ? highlights : []);
    setProfilePostDetail(null);
    setSearchFocused(false);
    setSearch("");
    setModal("account-view");
    if (!isOwn && person.serverBacked && person.username) {
      setProfileViewLoading(true);
      try {
        const result = await socialityRequest(`/api/users/${encodeURIComponent(person.username)}`, { method: "GET" });
        if (requestId !== profileViewRequestRef.current) return;
        const publicUser = result.user || {};
        const mappedPosts = (Array.isArray(result.posts) ? result.posts : []).map((row) => mapServerPost(row, serverUserId));
        setProfileViewUser({
          ...person,
          ...publicUser,
          id: String(publicUser.id || person.id),
          name: publicUser.name || publicUser.displayName || person.name,
          username: publicUser.username || person.username,
          handle: publicUser.handle || person.handle,
          avatar: publicUser.avatar || person.avatar,
          bio: publicUser.bio ?? person.bio ?? "",
          followers: Array.isArray(result.followers) ? result.followers : [],
          following: Array.isArray(result.following) ? result.following : [],
          followersCount: Number(result.stats?.followers || 0),
          followingCount: Number(result.stats?.following || 0),
          postsCount: Number(result.stats?.posts || 0),
          followingByMe: result.followingByMe === true,
          privateAccessRequired: result.privateAccessRequired === true,
          serverBacked: true,
        });
        setProfileViewPosts(mappedPosts);
        try {
          if (result.privateAccessRequired === true) { setProfileViewHighlights([]); throw Object.assign(new Error("Highlights privées"), { status: 404 }); }
          const highlightResult = await socialityRequest(`/api/story-highlights?username=${encodeURIComponent(person.username)}`, { method: "GET" });
          if (requestId === profileViewRequestRef.current) setProfileViewHighlights((Array.isArray(highlightResult.highlights) ? highlightResult.highlights : []).map((item) => ({ id: String(item.id), title: item.title || "Souvenir", story: mapServerStory(item.story || {}), serverBacked: true })));
        } catch (highlightError) {
          if (requestId === profileViewRequestRef.current) setProfileViewHighlights([]);
          if (highlightError?.status !== 404) console.warn("SOCIALITY_PUBLIC_HIGHLIGHTS_UNAVAILABLE", highlightError?.status || "network");
        }
        if (result.followingByMe === true) {
          setFollowing((current) => ({ ...current, [person.id]: true, [person.username]: true, [person.handle]: true }));
        }
      } catch (error) {
        if (requestId === profileViewRequestRef.current) notify(error?.message || "Le profil n'a pas pu être chargé depuis SOCIALITY.");
      } finally {
        if (requestId === profileViewRequestRef.current) setProfileViewLoading(false);
      }
    }
  };
  const toggleAccountFollow = (person) => {
    if (!person || person.id === "me" || person.id === serverUserId) return;
    return toggleFollow(person);
  };

  const togglePinChat = (id) => setPinnedChats((current) => ({ ...current, [id]: !current[id] }));
  const toggleArchiveChat = (id) => setArchivedChats((current) => ({ ...current, [id]: !current[id] }));
  const saveDraft = async () => {
    try {
      const selected = draftMediaList.length ? draftMediaList : (draftMedia ? [draftMedia] : []);
      const existingPost = editingPostId ? posts.find(post => post.id === editingPostId) : null;
      const fallbackMedia = existingPost?.mediaItems?.length ? existingPost.mediaItems : (existingPost?.mediaKey ? [{ url: existingPost.image || "", mediaKey: existingPost.mediaKey, type: existingPost.mediaType || "image/png", name: "Média existant" }] : []);
      const mediaItems = selected.length ? await persistMediaItems(selected) : fallbackMedia;
      const item = { id: `draft-${Date.now()}`, editingPostId: editingPostId || null, text: draft, category: draftCategory, mediaItems, tags: draftTags, mentions: draftMentions, location: draftLocation, audience: draftAudience, pollQuestion: draftPollQuestion, pollOptions: draftPollOptions, updatedAt: Date.now() };
      setDrafts((current) => [item, ...current.filter((entry) => entry.id !== item.id)]);
      setModal("");
      notify("Brouillon et médias enregistrés sur cet appareil.");
    } catch (error) { notify(error?.message || "Impossible d'enregistrer le brouillon."); }
  };
  const schedulePost = async () => {
    if (!draft.trim() && !draftMedia && !draftMediaList.length) return notify("Ajoute un texte ou un média avant de programmer.");
    if (!draftScheduleAt || new Date(draftScheduleAt).getTime() <= Date.now()) return notify("Choisis une date future pour la programmation.");
    try {
      const selected = draftMediaList.length ? draftMediaList : (draftMedia ? [draftMedia] : []);
      const mediaItems = await persistMediaItems(selected);
      const pollOptions = draftPollOptions.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 4);
      const poll = draftPollQuestion.trim() && pollOptions.length >= 2 ? { question: draftPollQuestion.trim(), options: pollOptions, votes: {}, voted: false } : null;
      setScheduledPosts((current) => [{ id: `scheduled-${Date.now()}`, ownerId: serverUserId, text: draft, category: draftCategory, mediaItems, image: mediaItems[0]?.url || "", mediaKey: mediaItems[0]?.mediaKey || "", mediaType: mediaItems[0]?.type?.startsWith("video/") ? "video" : mediaItems.length ? "image" : undefined, audience: draftAudience, tags: draftTags.split(/[ ,]+/).map((tag)=>tag.replace(/^#/,"")).filter(Boolean), mentions: draftMentions.split(/[ ,]+/).map((tag)=>tag.startsWith("@")?tag:`@${tag}`).filter((tag)=>tag.length>1), location: draftLocation.trim(), poll, scheduledAt: draftScheduleAt, createdAt: Date.now() }, ...current]);
      setDraft(""); setDraftMedia(null); setDraftMediaList([]); setModal(""); setDraftScheduleAt("");
      notify("Publication et médias programmés localement. Le navigateur doit rester ouvert à l'heure prévue.");
    } catch (error) { notify(error?.message || "Impossible de programmer cette publication."); }
  };
  const publishScheduledNow = async () => {
    notify("La programmation automatique côté serveur n'est pas encore disponible. Le brouillon reste enregistré sur cet appareil.");
  };

  const beginEditPost = (post) => {
    setEditingPostId(post.id); setDraft(post.text || ""); setDraftCategory(post.category || "Lifestyle");
    setDraftTags((post.tags || []).join(", ")); setDraftMentions((post.mentions || []).join(", ")); setDraftLocation(post.location || ""); setDraftAudience(post.audience || "Public");
    setDraftPollQuestion(post.poll?.question || ""); setDraftPollOptions((post.poll?.options || []).join(", "));
    setDraftMedia(null); setDraftMediaList([]); setModal("create"); setOpenPostMenu(null);
  };
  const isOwnedServerPost = (post) => {
    if (!post?.serverBacked || !post?.id) return false;
    const authorId = String(post.authorId || post.author?.id || "").trim().toLowerCase();
    const activeIds = [serverUserId, profile?.id].map((value) => String(value || "").trim().toLowerCase()).filter(Boolean);
    return post.own === true || Boolean(authorId && activeIds.some((activeId) => authorId === activeId));
  };

  const canonicalPostId = (value) => String(value && typeof value === "object" ? value.id || "" : value || "").replace(/^post-/, "").trim();

  const removeDeletedPostEverywhere = (rawId) => {
    const removedId = String(rawId || "").replace(/^post-/, "");
    if (!removedId) return;
    const keepOtherPosts = (current) => (Array.isArray(current) ? current : []).filter((item) => String(item?.id || "").replace(/^post-/, "") !== removedId);
    setPosts(keepOtherPosts);
    setReelServerPosts(keepOtherPosts);
    setProfileViewPosts(keepOtherPosts);
    setDiscoverData((current) => ({ ...current, posts: keepOtherPosts(current.posts) }));
    setProfilePostDetail((current) => current && String(current.id).replace(/^post-/, "") === removedId ? null : current);
    setComments((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setCommentsLoaded((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setCommentsOpen((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setLiked((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setSaved((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setPostReactions((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setReposts((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setReelLikes((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setReelComments((current) => { const next = { ...current }; delete next[removedId]; delete next[`post-${removedId}`]; return next; });
    setPhotoEditorTarget((current) => current && String(current.post?.id).replace(/^post-/, "") === removedId ? null : current);
    setReelsRetryToken((value) => value + 1);
    if (typeof window !== "undefined") {
      try {
        for (const key of Object.keys(window.localStorage)) {
          if (key.startsWith("sociality:post-detail:") && key.endsWith(`:${removedId}`)) window.localStorage.removeItem(key);
        }
      } catch {}
    }
  };

  const reconcileMissingPost = async (postOrId, error) => {
    const status = Number(error?.status || error?.response?.status || 0);
    const code = String(error?.code || error?.payload?.code || "");
    if (status !== 404 && !["POST_NOT_FOUND", "PUBLICATION_NOT_FOUND", "RESOURCE_NOT_FOUND"].includes(code)) return false;
    const rawId = typeof postOrId === "object" ? postOrId?.id : postOrId;
    const id = String(rawId || "").replace(/^post-/, "");
    if (id) removeDeletedPostEverywhere(id);
    void refreshServerFeed({ silent: true }).catch(() => false);
    setDiscoverRefresh((value) => value + 1);
    setReelsRetryToken((value) => value + 1);
    notify("Ce contenu a été retiré ou n'est plus accessible. SOCIALITY a actualisé le fil.");
    return true;
  };

  const deletePost = async (post) => {
    setOpenPostMenu(null);
    if (!post?.serverBacked || !post?.id) return notify("Cette publication n'est pas reliée au serveur. Recharge le fil avant de la supprimer.");
    const removedId = canonicalPostId(post);
    if (!removedId || removedId.length > 160) return notify("Identifiant de publication invalide. Actualise le fil et réessaie.");
    if (deletingPostIds[removedId]) return;
    if (!window.confirm("Supprimer définitivement cette publication, ses photos/vidéos et ses Réels associés ? Cette action ne peut pas être annulée.")) return;

    setDeletingPostIds((current) => ({ ...current, [removedId]: true }));
    try {
      let result;
      try {
        result = await socialityRequest(`/api/posts/${encodeURIComponent(removedId)}`, { method: "DELETE" });
      } catch (firstError) {
        // A DELETE can succeed at the database but lose its response while object
        // storage is finishing. A second call is safe: the server endpoint is idempotent.
        if (firstError?.status >= 500 || firstError?.status === 409) {
          await new Promise((resolve) => window.setTimeout(resolve, 650));
          result = await socialityRequest(`/api/posts/${encodeURIComponent(removedId)}`, { method: "DELETE" });
        } else {
          throw firstError;
        }
      }
      if (result?.cleanupPending) {
        await new Promise((resolve) => window.setTimeout(resolve, 800));
        try {
          const retried = await socialityRequest(`/api/posts/${encodeURIComponent(removedId)}`, { method: "DELETE" });
          if (retried) result = retried;
        } catch { /* The post remains safely hidden; server-side cleanup can be retried. */ }
      }

      removeDeletedPostEverywhere(removedId);
      if (modal === "profile-post" && String(profilePostDetail?.id || "").replace(/^post-/, "") === removedId) setModal("");
      await refreshServerFeed({ silent: true }).catch(() => false);
      notify(result?.cleanupPending
        ? "Publication retirée de SOCIALITY. Le nettoyage du stockage est incomplet ; relance la suppression lorsque le service sera rétabli."
        : "Publication, images, vidéos et Réel supprimés de SOCIALITY.");
    } catch (error) {
      if (error?.code === "POST_NOT_FOUND" || (error?.status === 404 && /publication|post/i.test(String(error?.message || "")))) {
        removeDeletedPostEverywhere(removedId);
        await refreshServerFeed({ silent: true }).catch(() => false);
        notify("Cette publication avait déjà disparu du serveur. Son ancienne carte a été retirée de ton fil.");
        return;
      }
      const messages = {
        POST_DELETE_FORBIDDEN: "Le serveur confirme que ce compte n'est pas propriétaire de cette publication. Recharge ton compte et vérifie la session utilisée.",
        POST_NOT_FOUND: "Cette publication est introuvable. Actualise le fil pour retrouver son état serveur.",
        SESSION_REQUIRED: "Ta session n'est plus valide. Reconnecte-toi puis réessaie la suppression.",
        POST_ID_INVALID: "L'identifiant de cette publication est invalide. Actualise le fil.",
      };
      notify(messages[error?.code] || error?.message || "La suppression n'a pas été confirmée. La publication n'a pas été retirée de l'interface.");
    } finally {
      setDeletingPostIds((current) => { const next = { ...current }; delete next[removedId]; return next; });
    }
  };

  const openPhotoEditor = (post, media) => {
    setOpenPostMenu(null);
    if (!isOwnedServerPost(post)) return notify("Reconnecte-toi avec le compte qui a publié cette photo pour la retoucher.");
    if (!media?.id || !(String(media.kind || "").toLowerCase() === "image" || String(media.mimeType || media.type || "").toLowerCase().startsWith("image/"))) {
      return notify("Ce média n'est pas une photo compatible avec le Studio Photo.");
    }
    setPhotoEditorTarget({ post, media });
  };

  const saveRetouchedPhoto = async (media, file) => {
    const target = photoEditorTarget;
    if (!target?.post?.id || !media?.id || !(file instanceof File)) throw new Error("La publication ou le fichier retouché est introuvable.");
    const postId = canonicalPostId(target.post);
    const mediaId = String(media.id);
    const endpoint = `/api/posts/${encodeURIComponent(postId)}/media/${encodeURIComponent(mediaId)}`;
    const prepared = await socialityRequest(endpoint, { method: "POST", body: {
      action: "prepare", fileName: file.name, mimeType: file.type, sizeBytes: file.size,
    } });

    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(prepared.uploadMethod || "PUT", prepared.uploadUrl, true);
      for (const [name, value] of Object.entries(prepared.uploadHeaders || {})) xhr.setRequestHeader(name, value);
      xhr.onload = () => xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(describeStorageUploadResponse(xhr) || `Le stockage a refusé la photo (HTTP ${xhr.status}).`));
      xhr.onerror = () => reject(new Error("Le téléversement de la photo retouchée a échoué. Vérifie ta connexion."));
      xhr.ontimeout = () => reject(new Error("Le téléversement a expiré. Réessaie."));
      xhr.timeout = 120000;
      xhr.send(file);
    });

    const completed = await socialityRequest(endpoint, { method: "POST", body: { action: "complete", ticket: prepared.ticket } });
    const cacheBust = `?v=${Date.now()}`;
    const patchOnePost = (item) => {
      if (String(item.id).replace(/^post-/, "") !== postId) return item;
      const mediaItems = (item.mediaItems || []).map((entry) => String(entry.id) === mediaId
        ? { ...entry, url: `/api/posts/media/${encodeURIComponent(mediaId)}${cacheBust}`, originalUrl: `/api/posts/media/${encodeURIComponent(mediaId)}${cacheBust}`, compatibleUrl: "", type: file.type, mimeType: file.type, kind: "image", name: file.name, sizeBytes: file.size }
        : entry);
      return { ...item, mediaItems, image: mediaItems[0]?.url || item.image, mediaType: mediaItems[0] ? "image" : item.mediaType };
    };
    setPosts((current) => current.map(patchOnePost));
    setReelServerPosts((current) => current.map(patchOnePost));
    setProfileViewPosts((current) => current.map(patchOnePost));
    setDiscoverData((current) => ({ ...current, posts: (current.posts || []).map(patchOnePost) }));
    setProfilePostDetail((current) => current ? patchOnePost(current) : current);
    setPhotoEditorTarget(null);
    await refreshServerFeed({ silent: true }).catch(() => false);
    notify(completed?.cleanupPending ? "Photo retouchée et publiée. Le nettoyage de l'ancien fichier est en attente." : "Photo retouchée et mise à jour dans ta publication.");
  };
  const repostPost = () => notify("La republication n'est pas encore raccordée au serveur. Aucun faux partage n'a été créé.");
  const reportPost = async (post) => {
    setOpenPostMenu(null);
    if (serverAuthStatus !== "authenticated") return notify("Connecte-toi pour envoyer un signalement à la modération.");
    if (!post?.id || post.serverBacked !== true) return notify("Seules les publications chargées depuis SOCIALITY peuvent être signalées.");
    const reason = String(window.prompt("Motif du signalement : spam, harassment, hate, violence, sexual, misinformation, impersonation, copyright ou other", "other") || "").trim().toLowerCase();
    if (!reason) return;
    const details = String(window.prompt("Détails facultatifs pour aider l'équipe de modération (1 200 caractères maximum).", "") || "").trim().slice(0, 1200);
    try {
      const targetType = post.mediaType === "video" ? "video" : "post";
      const result = await socialityRequest("/api/reports", { method: "POST", body: { targetType, targetId: canonicalPostId(post), reason, details } });
      notify(result.duplicate ? "Ce contenu a déjà été signalé récemment." : "Signalement transmis au centre de modération SOCIALITY.");
    } catch (error) {
      notify(error?.message || "Le signalement n'a pas pu être transmis.");
    }
  };
  const reportAccount = async (person) => {
    if (serverAuthStatus !== "authenticated") return notify("Connecte-toi pour envoyer un signalement à la modération.");
    if (!person?.id || person.serverBacked !== true || String(person.id) === String(serverUserId)) return notify("Ce compte ne peut pas être signalé depuis cet écran.");
    const reason = String(window.prompt("Motif du signalement : spam, harassment, hate, violence, sexual, misinformation, impersonation, copyright ou other", "other") || "").trim().toLowerCase();
    if (!reason) return;
    const details = String(window.prompt("Détails facultatifs pour aider l'équipe de modération (1 200 caractères maximum).", "") || "").trim().slice(0, 1200);
    try {
      const result = await socialityRequest("/api/reports", { method: "POST", body: { targetType: "account", targetId: String(person.id), reason, details } });
      notify(result.duplicate ? "Ce compte a déjà été signalé récemment." : "Signalement du compte transmis à la modération SOCIALITY.");
    } catch (error) { notify(error?.message || "Le signalement du compte n'a pas pu être transmis."); }
  };
  const reportComment = async (comment) => {
    if (serverAuthStatus !== "authenticated") return notify("Connecte-toi pour envoyer un signalement à la modération.");
    if (!comment?.id || comment.serverBacked !== true) return notify("Ce commentaire n'est pas encore relié au serveur.");
    const reason = String(window.prompt("Motif du signalement : spam, harassment, hate, violence, sexual, misinformation, impersonation, copyright ou other", "other") || "").trim().toLowerCase();
    if (!reason) return;
    const details = String(window.prompt("Détails facultatifs (1 200 caractères maximum).", "") || "").trim().slice(0, 1200);
    try { await socialityRequest("/api/reports", { method: "POST", body: { targetType: "comment", targetId: String(comment.id), reason, details } }); notify("Signalement de commentaire transmis à la modération."); }
    catch (error) { notify(error?.message || "Le signalement n'a pas pu être transmis."); }
  };
  const votePoll = () => notify("Les sondages ne sont pas encore pris en charge par l'API serveur.");
  const createCommunity = () => { setModal(""); notify("La création de communautés sera activée lorsque les routes et permissions serveur seront disponibles."); };
  const createEvent = () => { setModal(""); notify("La création d'événements n'est pas encore raccordée au serveur."); };
  const addCommunityPost = () => notify("Les publications de communauté ne sont pas encore raccordées au serveur.");
  const toggleCommunityJoin = () => notify("Les adhésions aux communautés ne sont pas encore enregistrées sur le serveur.");
  const openDraft = async (item) => {
    const mediaItems = await restoreLocalMediaList(item.mediaItems || [], "url");
    setEditingPostId(item.editingPostId && posts.some(post => post.id === item.editingPostId) ? item.editingPostId : null); setDraft(item.text || ""); setDraftCategory(item.category || "Lifestyle"); setDraftTags(item.tags || ""); setDraftMentions(item.mentions || ""); setDraftLocation(item.location || ""); setDraftAudience(item.audience || "Public"); setDraftPollQuestion(item.pollQuestion || ""); setDraftPollOptions(item.pollOptions || "Oui,Non"); setDraftMediaList(mediaItems); setDraftMedia(mediaItems[0] || null); setModal("create");
  };
  const archiveExpiredStories = () => {
    const now = Date.now();
    const expired = stories.filter((story) => story.createdAt && now - story.createdAt >= 24 * 60 * 60 * 1000);
    if (expired.length) { setStoryArchive((current) => [...expired.map((story) => ({ ...story, archivedAt: now })), ...current]); setStories((current) => current.filter((story) => !story.createdAt || now - story.createdAt < 24 * 60 * 60 * 1000)); }
  };
  const openCallPreview = (kind) => notify(`Les appels ${kind} ne sont pas encore connectés à un service audio/vidéo temps réel.`);
  const chooseMessageAttachment = (event) => {
    const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
    if (!(file.type.startsWith("image/") || file.type.startsWith("video/") || file.type.startsWith("audio/"))) { notify("Type de pièce jointe non pris en charge."); return; }
    if (file.size > 12 * 1024 * 1024) { notify("Pour cette bêta locale, limite les pièces jointes à 12 Mo."); return; }
    setMessageAttachment({ name: file.name, type: file.type, url: URL.createObjectURL(file), file });
  };
  const createHighlight = async (story) => {
    if (!story?.serverBacked || String(story.authorId || story.personId || "") !== String(serverUserId)) {
      return notify("Seules tes propres stories enregistrées sur SOCIALITY peuvent être mises à la une.");
    }
    const title = String(story.text || "Souvenir").trim().slice(0, 48) || "Souvenir";
    try {
      await socialityRequest("/api/story-highlights", { method: "POST", body: { storyId: story.id, title } });
      const refreshed = await socialityRequest("/api/story-highlights", { method: "GET" });
      setHighlights((Array.isArray(refreshed.highlights) ? refreshed.highlights : []).map((item) => ({ id: String(item.id), title: item.title || "Souvenir", story: mapServerStory(item.story || {}), serverBacked: true })));
      notify("Story ajoutée aux Stories à la une et synchronisée sur ton compte.");
    } catch (error) {
      notify(error?.message || "Impossible d'ajouter cette story à la une.");
    }
  };

  const renameHighlight = async (highlight) => {
    if (!highlight?.serverBacked) return;
    const title = window.prompt("Nouveau nom de cette story à la une :", highlight.title || "Souvenir");
    if (title === null || !title.trim()) return;
    try {
      const result = await socialityRequest(`/api/story-highlights/${encodeURIComponent(highlight.id)}`, { method: "PATCH", body: { title: title.trim().slice(0,48) } });
      setHighlights((current) => current.map((item) => String(item.id) === String(highlight.id) ? { ...item, title: result.highlight?.title || title.trim().slice(0,48) } : item));
      notify("Nom de la story à la une modifié.");
    } catch (error) { notify(error?.message || "Modification impossible."); }
  };

  const deleteHighlight = async (highlight) => {
    if (!highlight?.serverBacked) return;
    try {
      await socialityRequest(`/api/story-highlights/${encodeURIComponent(highlight.id)}`, { method: "DELETE" });
      setHighlights((current) => current.filter((item) => String(item.id) !== String(highlight.id)));
      notify("Story à la une supprimée.");
    } catch (error) {
      notify(error?.message || "Suppression impossible.");
    }
  };
  const recordWatch = (reel, seconds = 1) => { setWatchHistory((current) => { const entry = current.find((item) => item.id === reel.id); if (entry) return current.map((item) => item.id === reel.id ? { ...item, seconds: item.seconds + seconds, lastSeen: Date.now() } : item); return [{ id: reel.id, title: reel.title, author: reel.author?.name || "Créateur", seconds, lastSeen: Date.now() }, ...current].slice(0, 100); }); };
  const addCloseFriend = async (person) => {
    if (!person?.id || serverAuthStatus !== "authenticated") return notify("Connecte-toi pour gérer tes amis proches.");
    const enabled = !closeFriends.includes(String(person.id));
    try {
      await socialityRequest("/api/close-friends", { method: "POST", body: { userId: String(person.id), enabled } });
      setCloseFriends((current) => enabled ? [...new Set([...current.map(String), String(person.id)])] : current.filter((id) => String(id) !== String(person.id)));
      notify(enabled ? `${person.name || "Ce compte"} ajouté aux amis proches.` : `${person.name || "Ce compte"} retiré des amis proches.`);
    } catch (error) {
      notify(error?.message || "Mise à jour des amis proches impossible.");
    }
  };

  const activePerson = chatContacts.find((person) => person.id === activeChat) || null;
  const currentMessages = activeChat ? (chatMessages[activeChat] || []) : [];
  const currentHour = algorithmNow ? new Date(algorithmNow).getHours() : new Date().getHours();
  const algoTimeMood = currentHour >= 5 && currentHour < 11 ? "morning" : currentHour >= 21 || currentHour < 5 ? "sleep" : currentHour >= 17 ? "evening" : "idle";
  const algoFaceMood = !algoFaceEnabled ? "neutral" : algoFaceExpression === "idle" ? (algoFacePreset === "auto" ? algoTimeMood : algoFacePreset) : algoFaceExpression;
  const navItems = [
    { label: "Accueil", icon: "home" },
    { label: "Réels", icon: "play" },
    { label: "Messages", icon: "message" },
    { label: "Profil", icon: "user" },
  ];
  const mobileDockItems = [
    { label: "Accueil", icon: "home" },
    { label: "Découvrir", icon: "explore" },
    { label: "Notifications", icon: "bell", action: "notifications" },
    { label: "Profil", icon: "user" },
  ];
  const followingContacts = chatContacts.filter(isFollowingAccount);
  const totalUnread = Object.values(unread).reduce((sum, value) => sum + (value || 0), 0);
  const interestTotal = Math.max(1, Object.values(interestScores).reduce((sum, value) => sum + Math.max(0, value || 0), 0));
  const topInterests = Object.entries(interestScores).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const visibleStories = stories.filter((story) => algorithmNow === 0 || !story.createdAt || algorithmNow - story.createdAt < 24 * 60 * 60 * 1000);
  const storyGroups = Array.from(visibleStories.reduce((groups, story) => {
    const key = String(story.authorId || story.personId || story.handle || story.name || story.id);
    const group = groups.get(key) || [];
    group.push(story);
    groups.set(key, group);
    return groups;
  }, new Map()).entries()).map(([key, entries]) => {
    const ordered = entries.slice().sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    return {
      key,
      stories: ordered,
      latest: ordered[0],
      allSeen: ordered.every((story) => story.seen === true),
      isOwn: Boolean(serverUserId) && ordered.some((story) => String(story.authorId || story.personId || "") === String(serverUserId)),
    };
  }).sort((a, b) => Number(b.latest?.createdAt || 0) - Number(a.latest?.createdAt || 0));
  const ownStoryGroup = storyGroups.find((group) => group.isOwn) || null;
  const otherStoryGroups = storyGroups.filter((group) => !group.isOwn);
  useEffect(() => {
    if (page !== "Réels") return undefined;
    let active = true;
    const requestVersion = ++reelsRequestVersionRef.current;
    reelsLoadingMoreRef.current = false;
    setReelsLoadingMore(false);
    reelsRefreshInFlightRef.current = true;
    setReelsLoadStatus(reelServerPosts.length ? "ready" : "loading");
    setReelsLoadError("");

    const timeoutId = window.setTimeout(() => {
      if (!active || requestVersion !== reelsRequestVersionRef.current) return;
      active = false;
      reelsRefreshInFlightRef.current = false;
      setReelsLoadError("Le chargement a dépassé 15 secondes. Vérifie la connexion au serveur, puis réessaie.");
      setReelsLoadStatus(reelServerPosts.length ? "ready" : "error");
    }, 15000);

    socialityRequest("/api/reels?limit=18", { method: "GET" })
      .then((result) => {
        window.clearTimeout(timeoutId);
        if (!active || requestVersion !== reelsRequestVersionRef.current) return;
        const nextPosts = Array.isArray(result.posts) ? result.posts.map((row) => mapServerPost(row, serverUserId)) : [];
        const deletedIds = new Set((Array.isArray(result.deletedPostIds) ? result.deletedPostIds : []).map(String));
        const filteredNextPosts = nextPosts.filter((post) => !deletedIds.has(String(post.id)));
        const currentId = reelServerPosts[activeReelIndex]?.id ? String(reelServerPosts[activeReelIndex].id) : "";
        setReelServerPosts(filteredNextPosts);
        setReelsNextCursor(result.nextCursor || null);
        setReelPlaybackErrors({});
        setReelLikes((current) => ({
          ...current,
          ...Object.fromEntries(filteredNextPosts.map((post) => [post.id, post.likedByMe === true])),
        }));
        const preservedIndex = currentId ? filteredNextPosts.findIndex((post) => String(post.id) === currentId) : -1;
        setActiveReelIndex(preservedIndex >= 0 ? preservedIndex : 0);
        setReelPaused(false);
        setReelsLoadStatus("ready");
        reelsRefreshInFlightRef.current = false;
      })
      .catch((error) => {
        window.clearTimeout(timeoutId);
        if (!active || requestVersion !== reelsRequestVersionRef.current) return;
        const status = Number(error?.status || 0);
        const code = String(error?.payload?.code || error?.code || "");
        const diagnostic = [status ? `HTTP ${status}` : "", code].filter(Boolean).join(" · ");
        setReelsLoadError([error?.message || "Le flux vidéo est momentanément indisponible.", diagnostic,
          error?.payload?.relation ? `Table : ${error.payload.relation}` : "",
          Array.isArray(error?.payload?.missingRelations) && error.payload.missingRelations.length ? `Tables manquantes : ${error.payload.missingRelations.join(", ")}` : "",
        ].filter(Boolean).join(" · "));
        setReelsLoadStatus(reelServerPosts.length ? "ready" : "error");
        reelsRefreshInFlightRef.current = false;
      });

    return () => { active = false; reelsRefreshInFlightRef.current = false; window.clearTimeout(timeoutId); };
  }, [page, reelsRetryToken, serverAuthStatus, serverUserId]);

  useEffect(() => {
    if (page !== "Réels") return undefined;
    const handleReelsExitKey = (event) => {
      if (event.key !== "Escape" && !(event.altKey && event.key === "ArrowLeft")) return;
      event.preventDefault();
      Object.values(reelVideoRefs.current).forEach((video) => video?.pause?.());
      reelsLoadingMoreRef.current = false;
      setReelsLoadingMore(false);
      setReelPaused(true);
      setModal("");
      setPage("Accueil");
    };
    window.addEventListener("keydown", handleReelsExitKey);
    return () => window.removeEventListener("keydown", handleReelsExitKey);
  }, [page]);

  const reelsSourcePosts = reelsLoadStatus === "ready" ? reelServerPosts : [];
  const uploadedReels = reelsSourcePosts.flatMap((post) => {
    const mediaItems = Array.isArray(post.mediaItems) ? post.mediaItems : [];
    const videoMedia = mediaItems.find((media) => {
      const kind = String(media.kind || media.mediaType || "").toLowerCase();
      const mime = String(media.mimeType || media.type || "").toLowerCase();
      return kind === "video" || kind === "reel" || mime.startsWith("video/");
    });
    const mediaUrl = videoMedia?.url || (post.mediaType === "video" ? post.image : "");
    if (!mediaUrl) return [];
    return [{
      id: `post-${post.id}`,
      postId: post.id,
      author: post.author,
      title: post.text || "Nouveau Réel",
      description: post.text || "",
      views: "Nouveau",
      image: mediaUrl,
      originalImage: videoMedia?.originalUrl || mediaUrl,
      compatibleImage: videoMedia?.compatibleUrl || "",
      processingStatus: videoMedia?.processingStatus || "not_requested",
      mediaType: "video",
      category: post.category,
      filter: post.mediaFilter,
      music: post.musicLabel,
      audio: post.musicLabel || `Son original · ${post.author?.name || "SOCIALITY"}`,
      playbackSpeed: post.playbackSpeed,
      likes: post.likes || 0,
      likedByMe: post.likedByMe === true,
      savedByMe: post.savedByMe === true,
      comments: Number(post.comments || 0),
      shares: Number(post.shares || 0),
    }];
  });
  useEffect(() => {
    if (page === "Réels" && showAlgoInfo) setShowAlgoInfo(false);
  }, [page, showAlgoInfo]);

  const reelsToShow = [...uploadedReels].sort((a, b) => {
    const reelScore = (reel) => {
      const followed = following[reel.author?.name] ? 2.2 : 0;
      const interest = Math.min(4, (interestScores[reel.category] ?? 1) * 0.52);
      const creator = reel.author?.id || reel.author?.name;
      const relationship = Math.min(1.4, (creatorAffinity[creator] || 0) * 0.24);
      const muted = (mutedCategories[reel.category] || 0) * 1.25;
      return followed + interest + relationship - muted;
    };
    return reelScore(b) - reelScore(a);
  });
  const filteredReels = reelsToShow
    .filter((reel) => reelCategory === "Tout" || reel.category === reelCategory)
    .filter((reel) => reelFeedTab !== "Abonnements" || !!following[reel.author?.name]);
  const currentVisibleReel = filteredReels[activeReelIndex] || filteredReels[0] || null;

  useEffect(() => {
    Object.entries(reelVideoRefs.current).forEach(([id, video]) => {
      if (!video) return;
      video.muted = reelsMuted;
      const shouldPlay = page === "Réels" && currentVisibleReel?.id === id && !reelPaused;
      if (shouldPlay) {
        const playAttempt = video.play();
        if (playAttempt && typeof playAttempt.catch === "function") playAttempt.catch(() => {});
      } else {
        video.pause();
      }
    });
  }, [page, activeReelIndex, currentVisibleReel?.id, reelFeedTab, reelCategory, reelsMuted, reelPaused, reelsLoadStatus, filteredReels.length, posts.length]);

  useEffect(() => {
    if (page === "Réels" && reelsFeedRef.current) reelsFeedRef.current.scrollTo({ top: 0, behavior: "instant" });
  }, [reelFeedTab, reelCategory]);

  useEffect(() => {
    if (page !== "Réels" || !currentVisibleReel) return;
    if (lastRecordedReel.current !== currentVisibleReel.id) {
      recordWatch(currentVisibleReel, 1);
      lastRecordedReel.current = currentVisibleReel.id;
    }
  }, [page, activeReelIndex, currentVisibleReel?.id, reelFeedTab, reelCategory, reelsLoadStatus, posts.length]);

  const loadMoreReels = async () => {
    if (!reelsNextCursor || reelsLoadingMoreRef.current || page !== 'Réels') return;
    reelsLoadingMoreRef.current = true;
    setReelsLoadingMore(true);
    setReelsLoadError("");
    const requestVersion = reelsRequestVersionRef.current;
    try {
      const result = await socialityRequest(`/api/reels?limit=18&cursor=${encodeURIComponent(reelsNextCursor)}`, { method: 'GET' });
      if (requestVersion !== reelsRequestVersionRef.current || page !== 'Réels') return;
      const morePosts = Array.isArray(result.posts) ? result.posts.map((row) => mapServerPost(row, serverUserId)) : [];
      const deletedIds = new Set((Array.isArray(result.deletedPostIds) ? result.deletedPostIds : []).map(String));
      setReelServerPosts((current) => {
        const seen = new Set(current.map((post) => String(post.id)));
        return [...current.filter((post) => !deletedIds.has(String(post.id))), ...morePosts.filter((post) => !seen.has(String(post.id)) && !deletedIds.has(String(post.id)))];
      });
      setReelsNextCursor(result.nextCursor || null);
    } catch (error) {
      if (requestVersion === reelsRequestVersionRef.current) setReelsLoadError(error?.message || 'La suite du flux n’a pas pu être chargée.');
    } finally {
      reelsLoadingMoreRef.current = false;
      setReelsLoadingMore(false);
    }
  };

  const handleReelsScroll = (event) => {
    const container = event.currentTarget;
    const nextIndex = Math.max(0, Math.min(filteredReels.length - 1, Math.round(container.scrollTop / Math.max(1, container.clientHeight))));
    if (nextIndex !== activeReelIndex) {
      setActiveReelIndex(nextIndex);
      setReelPaused(false);
    }
    if (nextIndex >= filteredReels.length - 3 && reelsNextCursor) void loadMoreReels();
  };

  const retryReelPlayback = (reelId) => {
    const video = reelVideoRefs.current[reelId];
    setReelPlaybackErrors((current) => {
      const next = { ...current };
      delete next[reelId];
      return next;
    });
    if (!video) return;
    video.load();
    if (page === "Réels" && currentVisibleReel?.id === reelId && !reelPaused) {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
    }
  };

  const loadReelComments = async (reel, force = false) => {
    const postId = canonicalPostId(reel?.postId);
    const sourcePost = reelServerPosts.find((post) => String(post.id).replace(/^post-/, "") === postId);
    if (!postId || (!force && Object.prototype.hasOwnProperty.call(reelComments, reel.id))) return;
    if (sourcePost && !sourcePost.serverBacked) { setReelComments((current) => ({ ...current, [reel.id]: [] })); return; }
    setReelCommentsLoading((current) => ({ ...current, [reel.id]: true }));
    try {
      const result = await socialityRequest(`/api/posts/${encodeURIComponent(postId)}/comments`, { method: "GET" });
      const rows = Array.isArray(result.comments) ? result.comments.map((row) => ({
        id: String(row.id), parentCommentId: row.parent_comment_id ? String(row.parent_comment_id) : null,
        author: row.display_name || row.username || "Membre SOCIALITY",
        username: row.username || "", avatar: row.avatar_url || "",
        text: String(row.content || ""), createdAt: row.created_at || null,
      })) : [];
      const items = rows.filter((comment) => !comment.parentCommentId || !rows.some((parent) => parent.id === comment.parentCommentId))
        .map((comment) => ({ ...comment, replies: rows.filter((reply) => reply.parentCommentId === comment.id) }));
      setReelComments((current) => ({ ...current, [reel.id]: items }));
    } catch (error) {
      if (!(await reconcileMissingPost(postId, error))) notify(error?.message || "Les commentaires de ce Réel n'ont pas pu être chargés.");
    } finally {
      setReelCommentsLoading((current) => ({ ...current, [reel.id]: false }));
    }
  };

  const publishReelComment = async (event) => {
    event?.preventDefault();
    if (!requireAccount()) return;
    const reel = activeReel;
    const postId = canonicalPostId(reel?.postId);
    const content = reelCommentDraft.trim();
    if (!postId || !content) return;
    const sourcePost = reelServerPosts.find((post) => String(post.id).replace(/^post-/, "") === postId);
    if (sourcePost && !sourcePost.serverBacked) {
      setReelComments((current) => ({ ...current, [reel.id]: [...(current[reel.id] || []), { id: `local-reel-comment-${Date.now()}`, author: profile.name || "Moi", username: profile.username || "", avatar: profile.avatar || "", text: content, replies: [], createdAt: new Date().toISOString() }] }));
      setReelCommentDraft(""); setReelReplyTo(null);
      notify("Commentaire ajouté localement à ce Réel.");
      return;
    }
    try {
      await socialityRequest(`/api/posts/${encodeURIComponent(postId)}/comments`, { method: "POST", body: { content, parentCommentId: reelReplyTo || undefined } });
      setReelCommentDraft("");
      setReelReplyTo(null);
      await loadReelComments(reel, true);
      setReelServerPosts((current) => current.map((post) => canonicalPostId(post) === postId ? { ...post, comments: Number(post.comments || 0) + 1 } : post));
      setPosts((current) => current.map((post) => canonicalPostId(post) === postId ? { ...post, comments: Number(post.comments || 0) + 1 } : post));
      notify("Commentaire publié.");
    } catch (error) { if (!(await reconcileMissingPost(postId, error))) notify(error?.message || "Le commentaire n'a pas été enregistré."); }
  };

  const toggleReelLike = async (reel) => {
    if (!requireAccount()) return;
    const postId = canonicalPostId(reel?.postId);
    if (!postId) return;
    const sourcePost = reelServerPosts.find((post) => String(post.id).replace(/^post-/, "") === postId);
    if (sourcePost && !sourcePost.serverBacked) {
      const active = !(reelLikes[reel.id] ?? reel.likedByMe);
      setReelLikes((current) => ({ ...current, [reel.id]: active }));
      setLiked((current) => ({ ...current, [postId]: active }));
      setReelServerPosts((current) => current.map((post) => canonicalPostId(post) === postId ? { ...post, likedByMe: active, likes: Math.max(0, Number(post.likes || 0) + (active ? 1 : -1)) } : post));
      notify("Réaction enregistrée localement.");
      return;
    }
    try {
      const result = await socialityRequest(`/api/posts/${encodeURIComponent(postId)}/reaction`, { method: "POST", body: { reaction: "like" } });
      const active = result.active === true;
      const delta = Number.isFinite(Number(result.countDelta)) ? Number(result.countDelta) : (active ? 1 : -1);
      setReelLikes((current) => ({ ...current, [reel.id]: active }));
      const applyLike = (post) => canonicalPostId(post) === postId ? { ...post, likedByMe: active, myReaction: result.reaction || null, likes: Math.max(0, Number(post.likes || 0) + delta) } : post;
      setReelServerPosts((current) => current.map(applyLike));
      setPosts((current) => current.map(applyLike));
      setLiked((current) => ({ ...current, [postId]: active }));
    } catch (error) { if (!(await reconcileMissingPost(postId, error))) notify(error?.message || "La réaction n'a pas été enregistrée."); }
  };

  const toggleReelSave = async (reel) => {
    if (!requireAccount()) return;
    const postId = canonicalPostId(reel?.postId);
    if (!postId) return;
    const sourcePost = reelServerPosts.find((post) => String(post.id).replace(/^post-/, "") === postId);
    if (sourcePost && !sourcePost.serverBacked) {
      const next = !(saved[postId] ?? reel.savedByMe);
      setSaved((current) => ({ ...current, [postId]: next }));
      setReelServerPosts((current) => current.map((post) => canonicalPostId(post) === postId ? { ...post, savedByMe: next } : post));
      notify(next ? "Réel enregistré localement." : "Réel retiré des favoris locaux.");
      return;
    }
    try {
      const result = await socialityRequest(`/api/posts/${encodeURIComponent(postId)}/save`, { method: "POST", body: {} });
      setSaved((current) => ({ ...current, [postId]: result.saved === true }));
      setReelServerPosts((current) => current.map((post) => canonicalPostId(post) === postId ? { ...post, savedByMe: result.saved === true } : post));
      notify(result.saved ? "Réel ajouté à tes favoris." : "Réel retiré de tes favoris.");
    } catch (error) { if (!(await reconcileMissingPost(postId, error))) notify(error?.message || "Impossible de modifier tes favoris."); }
  };

  const shareReel = async (reel) => {
    const shareData = { title: `${reel.author?.name || "SOCIALITY"} · Réel`, text: reel.title || "Découvre ce Réel sur SOCIALITY.", url: typeof window !== "undefined" ? window.location.href : "" };
    let target = "copy_link";
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share(shareData);
        target = "native_share";
      } else if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareData.text} ${shareData.url}`);
        notify("Lien de partage copié.");
      } else { notify("Le partage n'est pas pris en charge par ce navigateur."); return; }
      if (reel?.postId && serverAuthStatus === "authenticated") {
        try {
          const result = await socialityRequest(`/api/posts/${encodeURIComponent(canonicalPostId(reel.postId))}/share`, { method: "POST", body: { target } });
          setReelServerPosts((current) => current.map((post) => canonicalPostId(post) === canonicalPostId(reel.postId) ? { ...post, shares: Number(result.shares || 0) } : post));
        } catch (error) { if (!(await reconcileMissingPost(reel.postId, error))) notify(`Réel partagé, mais le compteur n'a pas été enregistré : ${error?.message || "erreur serveur"}`); }
      }
    } catch (error) {
      if (error?.name !== "AbortError") notify("Partage indisponible sur cet appareil.");
    }
  };

  const algoTopicMap = [
    { topic: "Sport", words: ["football", "foot", "soccer", "sport", "match", "joueur", "athlete", "athlète"] },
    { topic: "Gaming", words: ["gaming", "jeu", "jeux", "game", "gaming", "console", "esport", "e-sport"] },
    { topic: "Technologie", words: ["technologie", "tech", "ia", "intelligence artificielle", "programmation", "code"] },
    { topic: "Musique", words: ["musique", "son", "chanson", "concert", "rap", "instrument"] },
    { topic: "Créativité", words: ["art", "design", "dessin", "photo", "photographie", "créativité", "creation", "création"] },
    { topic: "Voyage", words: ["voyage", "voyager", "pays", "ville", "aventure", "nature"] },
    { topic: "Lifestyle", words: ["lifestyle", "mode", "style", "quotidien", "cuisine", "bien-être"] },
  ];
  const findAlgoTopic = (text) => {
    const lower = text.toLocaleLowerCase("fr");
    return algoTopicMap.find((item) => item.words.some((word) => lower.includes(word)))?.topic || null;
  };
  const buildAlgoResults = (query) => {
    const lower = query.toLocaleLowerCase("fr").trim();
    const topic = findAlgoTopic(lower);
    const tokens = lower.split(/[^a-zà-ÿ0-9@#]+/i).filter((word) => word.length > 2 && !["des", "les", "une", "des", "pour", "avec", "dans", "moi", "montre", "cherche", "recherche", "trouve", "vidéo", "videos", "video", "comptes", "compte", "publications", "contenus", "sur", "qui", "est", "sont", "mon", "mes", "plus", "moins"].includes(word));
    const match = (value) => {
      const valueText = String(value || "").toLocaleLowerCase("fr");
      if (topic && valueText.includes(topic.toLocaleLowerCase("fr"))) return true;
      if (!tokens.length) return false;
      return tokens.some((word) => valueText.includes(word));
    };
    const results = [];
    const add = (item) => { if (item && !results.some((result) => result.id === item.id)) results.push(item); };

    // SOCIAL est l'unique univers. Découverte, rencontres et gaming sont des fonctions intégrées.
    posts.filter((post) => !hiddenPosts[post.id] && (match(`${post.text} ${post.author?.name} ${post.author?.handle} ${post.category} ${(post.tags || []).join(" ")}`) || (topic && post.category === topic)))
      .slice(0, 4).forEach((post) => add({ id: `post-${post.id}`, kind: "Publication", title: post.author?.name || "Membre", subtitle: `${post.category || "Social"} · ${post.text}`, target: "post", query: post.author?.name || query }));

    if (/vidéo|video|réel|reel|clip|gaming|jeu|joueur|esport/.test(lower)) {
      reelsToShow.filter((reel) => match(`${reel.title} ${reel.author?.name} ${reel.category}`) || (topic && reel.category === topic) || (/gaming|jeu|joueur|esport/.test(lower) && reel.category === "Gaming"))
        .slice(0, 4).forEach((reel) => add({ id: `reel-${reel.id}`, kind: "Réel", title: reel.title, subtitle: `${reel.author?.name || "Créateur"} · ${reel.category}`, target: "reels", query: reel.title }));
    }

    if (/compte|créateur|createur|personne|profil|ami|abonné|abonne/.test(lower)) {
      chatContacts.filter((person) => match(`${person.name} ${person.handle}`)).slice(0, 5)
        .forEach((person) => add({ id: `person-${person.id}`, kind: "Compte", title: person.name, subtitle: `${person.handle || "Membre SOCIALITY"} · ${person.online ? "En ligne" : "Compte"}`, target: "person", query: person.name }));
    }
    if (/communauté|communaute|groupe/.test(lower)) {
      communities.filter((community) => match(`${community.name} ${community.topic} ${community.description}`)).slice(0, 4)
        .forEach((community) => add({ id: `community-${community.id}`, kind: "Communauté", title: community.name, subtitle: `${community.topic || "Communauté"} · ${community.members || 0} membre(s)`, target: "community", query: community.name }));
    }
    if (/jeu|gaming|joueur|esport|console/.test(lower)) {
      posts.filter((post) => post.category === "Gaming" && !hiddenPosts[post.id] && (match(`${post.text} ${post.author?.name} ${(post.tags || []).join(" ")}`) || /gaming|jeu|joueur|esport|console/.test(lower))).slice(0, 4)
        .forEach((post) => add({ id: `game-${post.id}`, kind: "Gaming", title: post.author?.name || "Joueur", subtitle: post.text, target: "reels", query: post.text }));
      reelsToShow.filter((reel) => reel.category === "Gaming" && (match(`${reel.title} ${reel.author?.name}`) || /gaming|jeu|joueur|esport|console/.test(lower))).slice(0, 4)
        .forEach((reel) => add({ id: `arcade-${reel.id}`, kind: "Jeu / Réel", title: reel.title, subtitle: `${reel.author?.name || "Joueur"} · Gaming`, target: "reels", query: reel.title }));
    }
    if (/#|hashtag/.test(lower) && topic) {
      add({ id: `hashtag-${topic}`, kind: "Hashtag", title: `#${topic.toLocaleLowerCase("fr")}`, subtitle: `Publications et Réels du sujet ${topic}`, target: "post", query: topic });
    }
    return results.slice(0, 8);
  };

  const processAlgoMessage = (raw) => {
    const text = raw.trim();
    const lower = text.toLocaleLowerCase("fr");
    const topic = findAlgoTopic(lower);
    let reply = "Je suis ALGO, l’assistant de SOCIALITY. Je peux rechercher les contenus chargés, expliquer le fil, ajuster tes préférences, ouvrir les réglages, calculer des opérations simples et résumer l’activité disponible. Selon la configuration de SOCIALITY, les réponses conversationnelles peuvent être générées par Qwen ou par le moteur local.";
    let results = [];
    let handled = false;

    const activitySummary = () => `Voici l'activité actuellement enregistrée sur cet appareil : ${posts.length} publication(s), ${stories.length} story(s), ${Object.values(chatMessages).reduce((total, messages) => total + messages.length, 0)} message(s) et ${Object.keys(following).filter((key) => following[key]).length} compte(s) suivi(s). Ces chiffres décrivent les données chargées ici, pas des statistiques globales du réseau.`;
    const accentNames = [{ match: /violet|mauve|og|original/, color: "#a78bfa", label: "Violet OG" }, { match: /bleu|blue|glacier/, color: "#65a9ff", label: "Bleu glacier" }, { match: /cyan|turquoise|teal/, color: "#57c5d8", label: "Turquoise" }, { match: /vert|green/, color: "#75c99a", label: "Vert" }, { match: /argent|gris|silver|neutre/, color: "#aeb8c7", label: "Argent" }];

    const navigationIntents = [
      { pattern: /\b(ouvre|ouvrir|va dans|va sur|affiche|montre)\b.*\b(message|messages|messagerie|inbox)\b/, destination: "Messages", label: "tes messages" },
      { pattern: /\b(ouvre|ouvrir|va dans|va sur|affiche|montre)\b.*\b(profil|mon compte)\b/, destination: "Profil", label: "ton profil" },
      { pattern: /\b(ouvre|ouvrir|va dans|va sur|affiche|montre)\b.*\b(reels|réels|réel|reel|vidéos courtes)\b/, destination: "Réels", label: "les Réels" },
      { pattern: /\b(ouvre|ouvrir|va dans|va sur|affiche|montre)\b.*\b(discover|découvrir|explorer)\b/, destination: "Découvrir", label: "Discover" },
      { pattern: /\b(ouvre|ouvrir|va dans|va sur|affiche|montre)\b.*\b(accueil|fil d'actualité|fil)\b/, destination: "Accueil", label: "l'accueil" },
      { pattern: /\b(ouvre|ouvrir|va dans|va sur|affiche|montre)\b.*\b(paramètres|parametres|réglages|reglages)\b/, destination: "Paramètres", label: "les paramètres" },
    ];
    const navigationIntent = navigationIntents.find((intent) => intent.pattern.test(lower));
    if (navigationIntent) {
      setShowAlgoInfo(false);
      goTo(navigationIntent.destination);
      reply = `Je t'ouvre ${navigationIntent.label}.`;
      handled = true;
    }

    if (!handled && /^(salut|bonjour|bonsoir|yo|hey|coucou|hello)\b/.test(lower)) {
      reply = "Salut ! Je suis là. Tu veux découvrir quelque chose sur SOCIALITY, organiser ton fil, retrouver un contenu ou simplement discuter de ce que tu construis ?";
      handled = true;
    } else if (/^(merci|merci beaucoup|thanks|thx)\b/.test(lower)) {
      reply = "Avec plaisir ! On continue quand tu veux. Tu peux me demander de chercher un contenu, d'ajuster tes préférences ou de t'expliquer une fonctionnalité de SOCIALITY.";
      handled = true;
    } else if (/comment (ça|ca) va|comment vas-tu|tu vas bien/.test(lower)) {
      reply = "Tout fonctionne de mon côté et je suis prêt à t'aider. Et toi, qu'est-ce qu'on prépare sur SOCIALITY aujourd'hui ?";
      handled = true;
    } else if (/qui es-tu|qui est algo|présente-toi|presente-toi/.test(lower)) {
      reply = "Je suis ALGO, l'assistant et le moteur de découverte de SOCIALITY. Je peux agir sur les préférences disponibles, rechercher dans les contenus chargés et t'aider à naviguer. Selon la configuration du serveur, ma génération conversationnelle utilise Qwen, un moteur neuronal privé ou le moteur Core local.";
      handled = true;
    } else if (/aide-moi|aide moi|que peux-tu faire|que peux tu faire|comment tu peux m'aider/.test(lower)) {
      reply = "Je peux t'aider à trouver des publications, vidéos, comptes et communautés, ouvrir les espaces de SOCIALITY, ajuster tes centres d'intérêt, personnaliser le fil et consulter les données locales disponibles. Essaie par exemple : « Trouve des vidéos de football » ou « Ouvre mes préférences ».";
      handled = true;
    }

    if (!handled && /fond couronne|fond couronne original|wallpaper couronne|couronne en fond/.test(lower)) {
      chooseWallpaper("fond-2");
      reply = "Fond 2 est le fond principal de SOCIALITY. Les neuf visuels sont disponibles dans la bibliothèque de fonds.";
      handled = true;
    } else if (/mode sombre|thème sombre|theme sombre|fond noir|passe en noir/.test(lower)) {
      selectThemePreference("dark");
      reply = "Le thème sombre est activé. Les surfaces passent au noir et les textes au blanc pour conserver le contraste.";
      handled = true;
    } else if (/mode clair|thème clair|theme clair|fond blanc|passe en blanc/.test(lower)) {
      selectThemePreference("dark");
      reply = "SOCIALITY utilise actuellement un thème sombre unifié. Le mode clair est en cours d'harmonisation et n'est pas disponible dans cette version.";
      handled = true;
    } else if (/couleur.*(accent|interface|sociality|bouton)|accent.*(violet|bleu|cyan|turquoise|vert|argent)/.test(lower)) {
      const selectedAccent = accentNames.find((entry) => entry.match.test(lower));
      if (selectedAccent) {
        setAccentColor(selectedAccent.color);
        reply = `La couleur signature ${selectedAccent.label} est appliquée. Tu peux la modifier depuis Personnaliser SOCIALITY.`;
      } else {
        setModal("appearance");
        reply = "Je t'ouvre les réglages de personnalisation pour choisir la couleur signature.";
      }
      handled = true;
    } else if (/transparence.*navigation|navigation.*transparente|barre.*verre|glass.*navigation/.test(lower)) {
      setNavGlassOpacity(58);
      setNavGlassBlur(32);
      reply = "La barre de navigation passe en verre plus transparent avec un flou renforcé. Tu peux ajuster ces deux valeurs dans Personnaliser SOCIALITY.";
      handled = true;
    } else if (/police.*(arrondie|douce)|typographie.*arrondie/.test(lower)) {
      setFontStyle("rounded"); reply = "La typographie arrondie est activée."; handled = true;
    } else if (/police.*(éditoriale|editoriale|sérieuse|serieuse)|typographie.*éditoriale/.test(lower)) {
      setFontStyle("editorial"); reply = "La typographie éditoriale est activée."; handled = true;
    } else if (/police.*(système|systeme|défaut|defaut)|typographie.*(système|systeme)/.test(lower)) {
      setFontStyle("system"); reply = "La typographie système est activée."; handled = true;
    } else if (/interface.*compacte|densité.*compacte|densite.*compacte/.test(lower)) {
      setUiDensity("compact"); reply = "L'interface compacte est activée."; handled = true;
    } else if (/interface.*aérée|interface.*aeree|densité.*aérée|densite.*aeree/.test(lower)) {
      setUiDensity("spacious"); reply = "L'interface aérée est activée."; handled = true;
    } else if (/interface.*normale|densité.*normale|densite.*normale/.test(lower)) {
      setUiDensity("comfortable"); reply = "L'espacement normal est rétabli."; handled = true;
    } else if (/résume.*activité|resume.*activité|mes statistiques|mon activité|mon activite/.test(lower)) {
      reply = activitySummary();
      handled = true;
    } else if (/fond d.?écran|arrière.?plan|wallpaper|ambiance visuelle/.test(lower)) {
      setShowAlgoInfo(false);
      setModal("wallpaper-picker");
      reply = "Je t'ouvre la bibliothèque de fonds. Fond 2 est le fond principal et les huit autres visuels restent disponibles.";
      handled = true;
    } else if (/mes centres d.?intérêt|mes centres d.?interet|mes goûts|mes gouts|mes préférences|mes preferences/.test(lower)) {
      const preferred = Object.entries(interestScores).sort((a, b) => b[1] - a[1]).slice(0, 5);
      reply = `Voici ce que j'ai appris sur tes goûts : ${preferred.map(([name, score]) => `${name} (${Math.round(score)}/12)`).join(", ")}. Tu peux les ajuster directement dans mon panneau « Mes centres d'intérêt ».`;
      handled = true;
    } else if (/désactive|desactive|coupe|arrête.*personnalis|arrete.*personnalis/.test(lower)) {
      setAlgoPersonalization(false); setAlgoChronological(true);
      reply = "C'est noté. J'ai désactivé le classement personnalisé sur cet appareil. Ton fil Pour toi affichera maintenant les publications dans l'ordre chronologique. Tu pourras réactiver les recommandations quand tu le souhaites.";
      handled = true;
    } else if (/active.*personnalis|réactive|reactive|recommandations personnalisées/.test(lower)) {
      setAlgoPersonalization(true); setAlgoChronological(false);
      reply = "C'est réactivé ! Je reprends le classement personnalisé avec tes centres d'intérêt, tes abonnements, tes interactions, la fraîcheur et la diversité.";
      handled = true;
    } else if (/chronologique|ordre du temps|plus récent|plus recentes|plus récentes/.test(lower)) {
      setAlgoChronological(true);
      reply = "D'accord. Ton fil passe en mode chronologique : les publications les plus récentes apparaissent d'abord. Je garde tes préférences en mémoire sans les utiliser pour classer ce fil.";
      handled = true;
    } else if (/réinitialise|reinitialise|remets.*zéro|remets.*zero|oublie mes préférences|oublie mes preferences/.test(lower)) {
      setInterestScores({ Lifestyle: 1, Créativité: 1, Technologie: 1, Gaming: 1, Sport: 1, Musique: 1, Voyage: 1 });
      setMutedCategories({}); setHiddenPosts({}); setCreatorAffinity({}); setAlgoPersonalization(true); setAlgoChronological(false);
      reply = "C'est fait. J'ai remis à zéro ton profil de recommandations local. Je repars de préférences neutres et j'apprendrai à partir de tes prochains choix.";
      handled = true;
    } else if (/crée|cree|collection/.test(lower) && /collection/.test(lower) && !/recherche|cherche|trouve|ajoute|range|enregistre/.test(lower)) {
      const nameMatch = text.match(/collection(?:\s+(?:appelée|appelee|nommée|nommee|pour|sur|:))?\s+(.+)$/i);
      let name = (nameMatch?.[1] || "Mes découvertes").replace(/[.!?]+$/, "").trim();
      name = name.trim() || "Mes découvertes";
      const id = `collection-${Date.now()}`;
      setAlgoCollections((current) => current.some((item) => item.name.toLowerCase() === name.toLowerCase()) ? current : [...current, { id, name, items: [] }]);
      reply = `J'ai préparé la collection « ${name} » dans ton espace local. Tu peux ensuite me dire « ajoute les résultats à ma collection ${name} » pour y ranger tes découvertes.`;
      handled = true;
    } else if (/ajoute|range|enregistre/.test(lower) && /collection/.test(lower)) {
      const nameMatch = text.match(/collection\s+(.+)$/i);
      const name = (nameMatch?.[1] || "Mes découvertes").replace(/[.!?]+$/, "").trim();
      const itemsToSave = lastAlgoResults.slice(0, 6).map((item) => ({ id: item.id, title: item.title, kind: item.kind }));
      if (!itemsToSave.length) {
        reply = "Bien sûr. Fais d'abord une recherche avec moi, puis demande-moi d'ajouter les résultats à une collection.";
      } else {
        setAlgoCollections((current) => {
          const existing = current.find((item) => item.name.toLowerCase() === name.toLowerCase());
          if (existing) return current.map((item) => item.id === existing.id ? { ...item, items: [...item.items, ...itemsToSave.filter((entry) => !item.items.some((savedItem) => savedItem.id === entry.id))] } : item);
          return [...current, { id: `collection-${Date.now()}`, name, items: itemsToSave }];
        });
        reply = `C'est rangé ! J'ai ajouté ${itemsToSave.length} résultat(s) à « ${name} ». Tu retrouveras cette collection dans ALGO.`;
      }
      handled = true;
    } else if (/plus de|davantage|j'aime|j adore|j'adore|je préfère|je prefere|m'intéresse|m interesse|privilégie|privilegie/.test(lower) && topic) {
      updateInterest(topic, 1.25);
      setMutedCategories((current) => ({ ...current, [topic]: Math.max(0, (current[topic] || 0) - 0.8) }));
      setAlgoPersonalization(true); setAlgoChronological(false);
      reply = `Compris 💜 Je vais donner davantage de place à « ${topic} » dans tes recommandations SOCIAL. Je garde aussi une part de découverte pour ne pas t'enfermer dans un seul sujet.`;
      handled = true;
    } else if (/moins de|ne veux (?:presque )?plus|je ne veux pas|arrête de me montrer|arrete de me montrer|masque/.test(lower) && topic) {
      setInterestScores((current) => ({ ...current, [topic]: Math.max(0.1, (current[topic] ?? 1) - 1.1) }));
      setMutedCategories((current) => ({ ...current, [topic]: Math.min(5, (current[topic] || 0) + 1.1) }));
      reply = `Compris. Je vais réduire fortement les contenus « ${topic} » dans tes recommandations. Tu peux toujours les rechercher toi-même quand tu en as envie.`;
      handled = true;
    } else if (/pourquoi/.test(lower)) {
      reply = algoFocus
        ? `Cette publication est dans ton fil parce qu'elle correspond à « ${algoFocus.category} »${algoFocus.followed ? ", vient d'un compte que tu suis" : ""}. Je tiens aussi compte de sa fraîcheur et de la diversité du fil. Ce sont des signaux de classement, pas une vérité absolue.`
        : "Dans l'univers SOCIAL, je classe les contenus à partir de plusieurs signaux : tes centres d'intérêt, les comptes suivis, tes interactions, la fraîcheur et la diversité des créateurs. Ouvre le menu d'une publication puis « Pourquoi ce contenu ? » pour une explication précise.";
      handled = true;
    } else if (/collection/.test(lower) && /mes|liste|montre|voir|affiche/.test(lower)) {
      reply = algoCollections.length ? `Voici tes collections : ${algoCollections.map((item) => `${item.name} (${item.items.length})`).join(", ")}. Tu peux m'en demander une en particulier.` : "Tu n'as pas encore de collection. Dis-moi par exemple « crée une collection Mon football » et je la préparerai.";
      handled = true;
    } else if (/comment tu fonctionnes|qui es-tu|qui es tu|que peux-tu faire|que peux tu faire|aide-moi|aide moi/.test(lower)) {
      reply = "Je suis ALGO, l’assistant de SOCIALITY. Je peux rechercher dans les contenus chargés, ajuster les préférences du fil, aider à naviguer, effectuer des calculs simples et organiser des collections. Je combine les fonctions de SOCIALITY, ses connaissances et le moteur de génération activé côté serveur. Si une demande dépasse mes capacités, je te le dirai plutôt que d’inventer une réponse.";
      handled = true;
    }

    if (!handled) {
      const quickMath = calculateSimpleAlgoMath(text);
      if (quickMath) {
        reply = quickMath;
        handled = true;
      }
    }

    if (!handled) {
      const patternReply = buildAlgoPatternReply(text);
      // A pattern hint is useful offline, but it must not block ALGO CORE from
      // trying its knowledge/context engine when the local action router has no answer.
      if (patternReply) reply = patternReply;
    }

    if (!handled) {
      const searchIntent = /cherche|recherche|trouve|montre|affiche|voir|vidéo|video|réel|reel|compte|créateur|createur|publication|hashtag|communauté|communaute|groupe|jeu|joueur|tendance|gaming|football|musique|technologie/.test(lower);
      if (searchIntent) {
        const query = text.replace(/^(?:algo[, ]*)?(?:cherche|recherche|trouve|montre(?:-moi)?|affiche|je veux voir)\s*/i, "").replace(/[.!?]+$/, "").trim() || text;
        results = buildAlgoResults(query);
        if (topic) updateInterest(topic, 0.18);
        setLastAlgoResults(results);
        if (results.length) reply = `J'ai trouvé ${results.length} résultat(s) dans SOCIALITY. Tu peux ouvrir une publication, un Réel, un compte ou une communauté, puis me demander de ranger tes découvertes dans une collection.`;
        else reply = `Je n'ai pas trouvé de résultat correspondant à « ${query} » dans les contenus actuellement chargés sur cet appareil. Essaie un autre mot-clé. Tu peux rechercher des publications, des vidéos, des comptes, des communautés ou des contenus gaming depuis le même espace SOCIAL.`;
        handled = true;
      }
    }
    if (!handled && topic) {
      reply = `Tu parles de « ${topic} ». Veux-tu que je t'en montre les contenus, que je cherche des comptes, ou que je donne plus de place à ce sujet dans ton fil ?`;
    }
    return { text: reply, results, handled, topic };
  };

  const sendAlgoMessage = async (event) => {
    event?.preventDefault();
    const text = algoInput.trim();
    if (!text || algoIsTyping) return;
    if (text.length > 4000) {
      notify("Ton message est trop long. ALGO accepte jusqu'à 4 000 caractères.");
      return;
    }

    const temporaryUserId = `algo-user-${Date.now()}`;
    setAlgoFaceExpression("thinking");
    setAlgoMessages((current) => [...current, { id: temporaryUserId, role: "user", text }]);
    setAlgoInput("");
    setAlgoIsTyping(true);

    try {
      const localResponse = processAlgoMessage(text);
      const shouldKeepLocalAction = localResponse.handled === true || (localResponse.results || []).length > 0;
      const localCoreResponse = shouldKeepLocalAction
        ? { reply: localResponse.text, intent: "sociality_action", topic: localResponse.topic || null, confidence: 1, sources: [], needsClarification: false }
        : createAlgoReply({
            message: text,
            history: algoMessages,
            knowledge: BUILTIN_ALGO_KNOWLEDGE,
            profile: { displayName: profile.nickname || profile.name || "" },
            personality: algoPersonality,
            responseLength: algoResponseLength,
          });

      let answer = {
        ...localCoreResponse,
        id: `algo-answer-${Date.now()}`,
        role: "assistant",
        text: localCoreResponse.reply || localResponse.text,
        results: localResponse.results || [],
      };

      if (serverAuthStatus === "authenticated" && serverUserId) {
        try {
          const persisted = await socialityRequest("/api/algo/chat", {
            method: "POST",
            body: {
              message: text,
              threadId: algoThreadId || null,
              localHandled: shouldKeepLocalAction,
              localActionOnly: shouldKeepLocalAction && ((localResponse.results || []).length > 0 || /(?:plus de|davantage|j’aime|j adore|je préfère|je prefere|m’intéresse|m interesse|privilégie|privilegie|moins de|ne veux plus|arrête de me montrer|arrete de me montrer|ajoute.*collection|crée.*collection|cree.*collection)/i.test(text)),
              localReply: shouldKeepLocalAction ? localResponse.text : "",
              results: localResponse.results || [],
              personality: algoPersonality,
              responseLength: algoResponseLength,
            },
          });
          setAlgoThreadId(persisted.threadId || "");
          setAlgoCloudStatus("synced");
          if (persisted.engineMode === "qwen_cloud" || persisted.connectionVerified === true) setAlgoProviderStatus((current) => current ? { ...current, connectionVerified: true, activeForUser: true, notice: "Connexion Qwen vérifiée par une réponse réelle." } : current);
          answer = {
            ...(persisted.assistantMessage || {}),
            id: persisted.assistantMessage?.id || answer.id,
            role: "assistant",
            text: persisted.reply || persisted.assistantMessage?.text || answer.text,
            results: persisted.assistantMessage?.results || localResponse.results || [],
            sources: persisted.assistantMessage?.sources || [],
            engineMode: persisted.engineMode || persisted.assistantMessage?.engineMode || null,
          };
          setAlgoMessages((current) => current.map((message) => message.id === temporaryUserId
            ? { ...message, id: persisted.userMessage?.id || message.id }
            : message));
        } catch (error) {
          setAlgoCloudStatus("local");
          if (algoQwenConsent && algoProviderStatus?.provider === "qwen") notify("Qwen n'a pas répondu. ALGO a conservé sa réponse de secours locale ; vérifie la configuration du service.");
          console.warn("ALGO_CORE_CLOUD_FALLBACK", { status: error?.status || "network", code: error?.code || "unknown" });
        }
      }

      setAlgoMessages((current) => [...current, answer]);
      setAlgoFaceExpression("speaking");
      window.setTimeout(() => setAlgoFaceExpression("satisfied"), 420);
      window.setTimeout(() => setAlgoFaceExpression("idle"), 2600);
    } catch (error) {
      console.error("ALGO_CORE_RESPONSE_FAILED", error);
      setAlgoFaceExpression("confused");
      notify("ALGO n'a pas pu terminer cette réponse. Réessaie avec une formulation plus précise.");
    } finally {
      setAlgoIsTyping(false);
    }
  };

  const startNewAlgoThread = async () => {
    setAlgoThreadId("");
    setAlgoPanelTab("chat");
    setAlgoMessages([{ id: `algo-welcome-${Date.now()}`, role: "assistant", text: "Nouvelle discussion ouverte. Que souhaites-tu explorer ? Je garde les réponses liées à des connaissances vérifiées et je te demande une précision quand il me manque des informations." }]);
    setLastAlgoResults([]);
    setAlgoInput("");
    setShowAlgoTuning(false);
    setAlgoFaceExpression("happy");
    if (serverAuthStatus !== "authenticated" || !serverUserId) return;
    try {
      const result = await socialityRequest("/api/algo/chat", { method: "POST", body: { action: "new_thread" } });
      setAlgoThreadId(result.threadId || "");
      setAlgoCloudStatus("synced");
    } catch (error) {
      setAlgoCloudStatus("local");
      console.warn("ALGO_NEW_THREAD_LOCAL_ONLY", { status: error?.status || "network" });
    }
  };

  const submitAlgoFeedback = async (messageId, rating) => {
    if (!messageId) return;
    setAlgoFeedback((current) => ({ ...current, [messageId]: rating }));
    if (serverAuthStatus !== "authenticated" || !serverUserId || !/^[0-9a-f-]{36}$/i.test(String(messageId))) return;
    try {
      await socialityRequest("/api/algo/feedback", { method: "POST", body: { messageId, rating } });
    } catch (error) {
      setAlgoFeedback((current) => {
        const next = { ...current };
        delete next[messageId];
        return next;
      });
      notify(error?.message || "Ton retour n'a pas pu être enregistré.");
    }
  };

  const clearAlgoHistory = async () => {
    if (typeof window !== "undefined" && !window.confirm("Effacer l'historique ALGO synchronisé de ce compte ? Cette action ne supprime aucune autre donnée SOCIALITY.")) return;
    if (serverAuthStatus === "authenticated" && serverUserId) {
      try {
        await socialityRequest("/api/algo/chat", { method: "DELETE" });
      } catch (error) {
        notify(error?.message || "L'historique synchronisé n'a pas pu être effacé.");
        return;
      }
    }
    setAlgoThreadId("");
    setAlgoMessages([{ id: `algo-welcome-${Date.now()}`, role: "assistant", text: "Historique effacé. Nous pouvons repartir sur une nouvelle discussion." }]);
    setAlgoFeedback({});
    notify("Historique ALGO effacé.");
  };

  const openAlgoResult = (result) => {
    const discoveredTopic = findAlgoTopic(`${result.title} ${result.subtitle}`);
    if (discoveredTopic) updateInterest(discoveredTopic, 0.12);
    setShowAlgoInfo(false);
    if (result.target === "messages") { goTo("Messages"); return; }
    if (result.target === "reels") { goTo("Réels"); notify("Ouverture de l'espace Réels."); return; }
    if (result.target === "person") { setSearch(result.query); goTo("Accueil"); notify(`Recherche du compte ${result.title}.`); return; }
    setSearch(result.query); goTo("Accueil");
  };

  // Render as soon as local hydration and the auth check finish. Feed, chats,
  // stories and optional profile sync continue in the background; none may
  // hold the entire application behind the branded boot screen.
  if (!hydrated || serverAuthStatus === "checking") {
    return <main className="sociality-boot-loader" aria-live="polite" aria-busy="true"><div className="sociality-boot-smoke" aria-hidden="true"><i/><i/><i/><i/></div><div className="sociality-boot-core"><div className="sociality-boot-emblem"><svg viewBox="0 0 72 58" fill="none" aria-hidden="true"><path d="M7 15 21 27 35 7 50 27 65 15 59 47H13L7 15Z" fill="currentColor"/><path d="M14 53H58" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/></svg></div><span className="sociality-boot-ring" aria-hidden="true"/><p className="sociality-boot-wordmark">SOCIALITY</p><p className="sociality-boot-status">Connexion sécurisée et synchronisation du fil…</p><div className="sociality-boot-progress"><span/></div></div><span className="sociality-boot-footer">MORE THAN SOCIAL · IT'S YOUR WORLD</span></main>;
  }

  return (
    <div data-sociality-v22="true" data-sociality-v24="true" data-sociality-v25="true" data-sociality-v26="true" data-sociality-v31="true" data-sociality-v32="true" data-sociality-v35="true" data-sociality-v110="true" data-sociality-phase="3" data-page-surface={pageBackgrounds[page] || (page === "Accueil" && feedMode === "Découverte" ? pageBackgrounds["Découvrir"] : "default") || "default"} data-profile-layout={profileAppearance.layout} data-mobile-layout="native-v2" data-server-auth={serverAuthStatus} data-chat-open={page === "Messages" && mobileChatOpen ? "true" : "false"} data-page={page} data-algo-open={showAlgoInfo ? "true" : "false"} data-feed={feedTab} data-feed-mode={feedMode} data-theme-preference={themePreference} data-visual-tone={resolvedTheme} data-wallpaper-style={wallpaperStyle} data-ui-density={uiDensity} data-font-style={fontStyle} data-wallpaper-media={wallpaperMediaType || "none"} data-wallpaper-scope={wallpaperScope} data-wallpaper-priority={wallpaperScope === "global" ? "global" : "section"} data-wallpaper-target={wallpaperTargetPage} data-wallpaper-active={wallpaperStyle === "custom" && Boolean(wallpaperMediaUrl) && (wallpaperScope === "global" || wallpaperTargetPage === page || (page === "Accueil" && feedMode === "Découverte" && wallpaperTargetPage === "Découvrir")) && ((pageBackgrounds[page] || (page === "Accueil" && feedMode === "Découverte" ? pageBackgrounds["Découvrir"] : "default")) === "default") ? "true" : "false"} data-custom-palette={appearancePaletteEnabled ? "true" : "false"} data-custom-design={fontFamily !== "manrope" || fontScale !== 100 || buttonRadius !== 14 ? "true" : "false"} data-focus-mode={wellbeingSettings.focusMode ? "on" : "off"} className="sociality-shell sociality-professional-ui relative isolate min-h-screen bg-[#0a0d13] pb-36 text-[#e8ecf4] selection:bg-violet-100 selection:text-violet-900" style={{
      "--led-color": ledColor,
      "--sociality-accent": accentColor,
      "--sociality-font-family": APPEARANCE_FONT_FAMILIES[fontFamily] || APPEARANCE_FONT_FAMILIES.manrope,
      "--sociality-font-scale": String(fontScale / 100),
      "--sociality-button-radius": `${buttonRadius}px`,
      "--personal-page": appearancePalette.page,
      "--personal-surface": appearancePalette.surface,
      "--personal-raised": appearancePalette.raised || DEFAULT_APPEARANCE_PALETTE.raised,
      "--personal-text": appearancePalette.text,
      "--personal-muted": appearancePalette.muted,
      "--personal-border": appearancePalette.border,
      "--personal-icon": appearancePalette.icon || DEFAULT_APPEARANCE_PALETTE.icon,
      "--personal-button": appearancePalette.button || DEFAULT_APPEARANCE_PALETTE.button,
      "--personal-button-text": appearancePalette.buttonText || DEFAULT_APPEARANCE_PALETTE.buttonText,
      "--personal-active": appearancePalette.active || DEFAULT_APPEARANCE_PALETTE.active,
      "--personal-separator": appearancePalette.separator || DEFAULT_APPEARANCE_PALETTE.separator,
      "--nav-glass-opacity": String(navGlassOpacity / 100),
      "--nav-glass-strength": `${navGlassOpacity}%`,
      "--nav-glass-blur": `${navGlassBlur}px`,
      "--sociality-card-radius": `${cardRadius}px`,
      "--profile-accent": profileAppearance.accent,
      "--profile-card-radius": `${profileAppearance.layout === "spotlight" ? 30 : profileAppearance.layout === "minimal" ? 16 : 24}px`,
      "--sociality-density-gap": uiDensity === "compact" ? "10px" : uiDensity === "spacious" ? "22px" : "16px",
      "--adaptive-surface": resolvedTheme === "dark" ? "#15191F" : "#FFFFFF",
      "--adaptive-raised": resolvedTheme === "dark" ? "#1C2128" : "#F7F8FA",
      "--adaptive-ink": resolvedTheme === "dark" ? "#F8F9FA" : "#17191D",
      "--adaptive-muted": resolvedTheme === "dark" ? "#A3A9B2" : "#646B75",
      "--adaptive-border": resolvedTheme === "dark" ? "#292F38" : "#DFE2E7",
      "--ui-page": resolvedTheme === "dark" ? "#08090B" : "#F3F4F5",
      "--ui-surface": resolvedTheme === "dark" ? "#101216" : "#FFFFFF",
      "--ui-raised": resolvedTheme === "dark" ? "#15191F" : "#F7F8FA",
      "--ui-text": resolvedTheme === "dark" ? "#F8F9FA" : "#17191D",
      "--ui-muted": resolvedTheme === "dark" ? "#A3A9B2" : "#646B75",
      "--ui-border": resolvedTheme === "dark" ? "#292F38" : "#DFE2E7",
      "--led-strength": ledIntensity === "soft" ? "0.32" : ledIntensity === "strong" ? "0.9" : "0.62",
      "--led-opacity": ledEnabled ? "1" : "0",
      "--sociality-wallpaper": wallpaperStyle === "crown"
        ? (resolvedTheme === "dark" ? 'linear-gradient(180deg,rgba(8,8,8,.46),rgba(8,8,8,.78)),url("/auth/sociality-cyber-night.jpg")' : 'linear-gradient(180deg,rgba(250,250,250,.38),rgba(250,250,250,.66)),url("/auth/sociality-cyber-night.jpg")')
        : wallpaperStyle === "city"
        ? (resolvedTheme === "dark" ? 'linear-gradient(180deg,rgba(8,8,8,.28),rgba(8,8,8,.56)),url("/sociality-city-wallpaper.png")' : 'linear-gradient(180deg,rgba(250,250,250,.42),rgba(250,250,250,.68)),url("/sociality-city-wallpaper.png")')
        : wallpaperStyle === "minimal"
          ? (resolvedTheme === "dark" ? 'linear-gradient(180deg,rgba(8,9,11,.58),rgba(8,9,11,.76)),url("/sociality-city-wallpaper.png")' : 'linear-gradient(180deg,rgba(250,250,250,.20),rgba(243,244,245,.42)),url("/sociality-city-wallpaper.png")')
        : wallpaperStyle === "night"
          ? (resolvedTheme === "dark" ? 'linear-gradient(180deg,rgba(8,8,8,.34),rgba(8,8,8,.68)),url("/auth/sociality-cyber-night.jpg")' : 'linear-gradient(180deg,rgba(250,250,250,.42),rgba(250,250,250,.72)),url("/auth/sociality-cyber-night.jpg")')
          : wallpaperStyle === "blue-depth"
            ? (resolvedTheme === "dark" ? 'linear-gradient(180deg,rgba(5,12,28,.22),rgba(5,12,28,.62)),url("/auth/sociality-blue-depth.jpg")' : 'linear-gradient(180deg,rgba(245,248,255,.28),rgba(232,239,251,.58)),url("/auth/sociality-blue-depth.jpg")')
            : wallpaperStyle === "golden-hour"
              ? (resolvedTheme === "dark" ? 'linear-gradient(180deg,rgba(10,12,22,.24),rgba(10,12,22,.62)),url("/auth/sociality-golden-hour.jpg")' : 'linear-gradient(180deg,rgba(250,246,242,.28),rgba(242,238,238,.62)),url("/auth/sociality-golden-hour.jpg")')
              : /^fond-[1-9]$/.test(wallpaperStyle)
                ? `linear-gradient(180deg,rgba(0,0,0,.28),rgba(0,0,0,.48)),url("/backgrounds/sociality-${wallpaperStyle}.jpg")`
              : wallpaperStyle === "design"
            ? `linear-gradient(135deg,${wallpaperColorA},${wallpaperColorB})`
            : wallpaperStyle === "custom"
              ? "linear-gradient(180deg,rgba(255,255,255,.08),rgba(0,0,0,.08))"
              : resolvedTheme === "dark"
                ? 'radial-gradient(ellipse at 14% 5%,rgba(167,139,250,.10),transparent 34%),repeating-linear-gradient(135deg,rgba(255,255,255,.018) 0 1px,transparent 1px 32px),linear-gradient(180deg,#080808 0%,#0b0b0c 58%,#101010 100%)'
                : 'radial-gradient(ellipse at 14% 5%,rgba(180,190,207,.14),transparent 34%),repeating-linear-gradient(135deg,rgba(60,68,82,.022) 0 1px,transparent 1px 32px),linear-gradient(180deg,#fafafa 0%,#f7f7f8 58%,#f0f0f1 100%)'
    }}>
      <div className="sociality-global-wallpaper" aria-hidden="true" style={{ display: page !== "Réels" && (wallpaperScope === "global" || wallpaperTargetPage === page || (page === "Accueil" && feedMode === "Découverte" && wallpaperTargetPage === "Découvrir")) && ((pageBackgrounds[page] || (page === "Accueil" && feedMode === "Découverte" ? pageBackgrounds["Découvrir"] : "default")) === "default") ? "block" : "none", backgroundImage: "var(--sociality-wallpaper)" }}>
        {wallpaperMediaType === "image" && wallpaperMediaUrl && <img src={wallpaperMediaUrl} alt="" className="absolute inset-0 h-full w-full object-cover" style={{objectPosition:`${wallpaperAdjustments.x}% ${wallpaperAdjustments.y}%`,transform:`scale(${wallpaperAdjustments.scale / 100}) rotate(${wallpaperAdjustments.rotation || 0}deg)`,transformOrigin:`${wallpaperAdjustments.x}% ${wallpaperAdjustments.y}%`,filter:`brightness(${wallpaperAdjustments.brightness}%) contrast(${wallpaperAdjustments.contrast}%) saturate(${wallpaperAdjustments.saturation}%) blur(${wallpaperAdjustments.blur}px)`,opacity:wallpaperAdjustments.opacity / 100}}/>}
        {wallpaperMediaType === "video" && wallpaperMediaUrl && <video src={wallpaperMediaUrl} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" style={{objectPosition:`${wallpaperAdjustments.x}% ${wallpaperAdjustments.y}%`,transform:`scale(${wallpaperAdjustments.scale / 100}) rotate(${wallpaperAdjustments.rotation || 0}deg)`,filter:`brightness(${wallpaperAdjustments.brightness}%) contrast(${wallpaperAdjustments.contrast}%) saturate(${wallpaperAdjustments.saturation}%) blur(${wallpaperAdjustments.blur}px)`,opacity:wallpaperAdjustments.opacity / 100}}/>}
        {wallpaperMediaUrl && <div className="absolute inset-0" style={{background:`rgba(0,0,0,${wallpaperAdjustments.overlay / 100})`}}/>}
        {wallpaperStyle === "design" && <><div className="absolute inset-0" style={{background:`linear-gradient(135deg,${wallpaperColorA},${wallpaperColorB})`}}/><svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" style={{opacity: wallpaperDetectedTone === "dark" ? .38 : .27}}><defs><pattern id="sociality-user-wallpaper-pattern" width="72" height="72" patternUnits="userSpaceOnUse">{wallpaperPattern === "dots" ? <circle cx="5" cy="5" r="2.2" fill={wallpaperDetectedTone === "dark" ? "#fff" : "#273148"}/> : wallpaperPattern === "grid" ? <path d="M72 0H0V72" fill="none" stroke={wallpaperDetectedTone === "dark" ? "#fff" : "#273148"} strokeWidth=".8"/> : wallpaperPattern === "waves" ? <path d="M0 18 Q18 0 36 18 T72 18 M0 54 Q18 36 36 54 T72 54" fill="none" stroke={wallpaperDetectedTone === "dark" ? "#fff" : "#273148"} strokeWidth="1.1"/> : <><circle cx="36" cy="36" r="25" fill="none" stroke={wallpaperDetectedTone === "dark" ? "#fff" : "#273148"} strokeWidth="1"/><circle cx="36" cy="36" r="9" fill="none" stroke={wallpaperDetectedTone === "dark" ? "#fff" : "#273148"} strokeWidth="1"/><path d="M36 0V72M0 36H72" stroke={wallpaperDetectedTone === "dark" ? "#fff" : "#273148"} strokeWidth=".7" opacity=".6"/></>}</pattern></defs><rect width="1440" height="900" fill="url(#sociality-user-wallpaper-pattern)"/></svg></>}
        <div className="sociality-wallpaper-theme-wash absolute inset-0" aria-hidden="true"/>
      </div>
      <style jsx global>{`
        
        :root { color-scheme: dark; }
        html, body { min-height:100%; background:#0a0d13; color:#e8ecf4; font-family:'Manrope','Avenir Next','Segoe UI',sans-serif; }
        body { letter-spacing:-0.012em; overflow-x:hidden; }
        h1,h2,h3,h4,.font-black { font-family:'Space Grotesk','Manrope','Segoe UI',sans-serif; letter-spacing:-0.035em; }
        button,input,textarea,select { font-family:inherit; }
        option { background:#171c26; color:#e8ecf4; }
        :focus-visible { outline:2px solid color-mix(in srgb,var(--led-color,#9b7bff) 72%,white); outline-offset:3px; }
        button { -webkit-tap-highlight-color:transparent; }
        input,textarea,select { color:#edf0f7; }
        input::placeholder,textarea::placeholder { color:#7f8a9c; opacity:1; }
        ::selection { background:rgba(167,139,250,.32); color:#fff; }
        ::-webkit-scrollbar { width:7px; height:7px; }
        ::-webkit-scrollbar-track { background:#10141d; }
        ::-webkit-scrollbar-thumb { background:#3b4352; border-radius:99px; }
        ::-webkit-scrollbar-thumb:hover { background:#7863b8; }
        body::after { content:''; position:fixed; inset:0; z-index:80; pointer-events:none; opacity:var(--led-opacity,1); border:1px solid color-mix(in srgb,var(--led-color,#d7e4ff) 62%,transparent); box-shadow:inset 0 0 12px color-mix(in srgb,var(--led-color,#d7e4ff) calc(var(--led-strength,.62)*32%),transparent),inset 0 0 42px color-mix(in srgb,var(--led-color,#d7e4ff) calc(var(--led-strength,.62)*18%),transparent),0 0 18px color-mix(in srgb,var(--led-color,#d7e4ff) 12%,transparent); background:linear-gradient(90deg,color-mix(in srgb,var(--led-color,#d7e4ff) 68%,transparent),transparent 22%,transparent 78%,color-mix(in srgb,var(--led-color,#d7e4ff) 68%,transparent)) top/100% 2px no-repeat,linear-gradient(90deg,color-mix(in srgb,var(--led-color,#d7e4ff) 68%,transparent),transparent 22%,transparent 78%,color-mix(in srgb,var(--led-color,#d7e4ff) 68%,transparent)) bottom/100% 2px no-repeat,linear-gradient(180deg,color-mix(in srgb,var(--led-color,#d7e4ff) 55%,transparent),transparent 24%,transparent 76%,color-mix(in srgb,var(--led-color,#d7e4ff) 55%,transparent)) left/2px 100% no-repeat,linear-gradient(180deg,color-mix(in srgb,var(--led-color,#d7e4ff) 55%,transparent),transparent 24%,transparent 76%,color-mix(in srgb,var(--led-color,#d7e4ff) 55%,transparent)) right/2px 100% no-repeat; }
        body::before { content:''; position:fixed; inset:9px; z-index:79; pointer-events:none; opacity:calc(var(--led-opacity,1)*.72); border:1px solid color-mix(in srgb,var(--led-color,#d7e4ff) 26%,transparent); border-radius:18px; box-shadow:inset 0 0 22px color-mix(in srgb,var(--led-color,#d7e4ff) 12%,transparent),0 0 24px color-mix(in srgb,var(--led-color,#d7e4ff) 10%,transparent); }
        .sociality-shell { background-image:radial-gradient(ellipse at 12% 0%,rgba(105,79,175,.14),transparent 34%),radial-gradient(ellipse at 94% 42%,rgba(57,110,136,.08),transparent 32%),linear-gradient(180deg,#0b0f16 0%,#0a0d13 68%,#0d1119 100%); }
        .sociality-shell [class*="shadow-[0_3px_18px"], .sociality-shell [class*="shadow-[0_4px_20px"] { box-shadow:0 14px 38px rgba(0,0,0,.22); }
        .sociality-shell [class*="focus:ring-violet"]:focus { --tw-ring-color:rgba(167,139,250,.28); }
        @media (prefers-reduced-motion:reduce) { *,*::before,*::after { scroll-behavior:auto!important; animation-duration:.01ms!important; transition-duration:.01ms!important; } }
      `}</style>
      <style jsx global>{`
        
        html, body { font-family: 'Manrope', 'Avenir Next', 'Segoe UI', sans-serif; background: #0a0d13; }
        body { letter-spacing: -0.012em; }
        h1, h2, h3, h4, .font-black { font-family: 'Space Grotesk', 'Manrope', 'Segoe UI', sans-serif; letter-spacing: -0.035em; }
        button, input, textarea, select { font-family: inherit; }
        button { -webkit-tap-highlight-color: transparent; }
      `}</style>
      <style jsx global>{`
        /* SOCIALITY reference refresh: pearl-grey social surfaces, dark Following panel, cinematic Reels. */
        .sociality-shell { background-image:var(--sociality-wallpaper) !important; background-size:cover !important; background-position:center bottom !important; background-repeat:no-repeat !important; background-attachment:fixed !important; background-color:#f7f8fa !important; color:#252833 !important; }
        .sociality-shell:not([data-page="Réels"]):not([data-feed="Abonnements"]) main { position:relative; }
        .sociality-shell:not([data-page="Réels"]):not([data-feed="Abonnements"]) main > section, .sociality-shell:not([data-page="Réels"]):not([data-feed="Abonnements"]) main article { backdrop-filter:blur(10px) saturate(120%); }
        .sociality-shell:not([data-page="Réels"]) header, .sociality-shell:not([data-page="Réels"]) nav[aria-label="Navigation principale"] { box-shadow:0 0 0 1px rgba(255,255,255,.72),0 0 18px rgba(183,205,235,.22),0 12px 34px rgba(70,83,110,.08) !important; }
        html, body { background:#f3f4f6 !important; color:#252833 !important; color-scheme:light; }
        .sociality-shell header { background:rgba(250,250,252,.88) !important; border-color:#e5e6ec !important; box-shadow:0 8px 28px rgba(38,41,54,.045); }
        .sociality-shell header [class*="bg-[#222934]"], .sociality-shell header [class*="bg-[#171c26]"] { background:#f0f1f5 !important; }
        .sociality-shell header [class*="border-[#343b48]"], .sociality-shell header [class*="border-[#353d49]"] { border-color:#e4e5eb !important; }
        .sociality-shell header [class*="text-[#f0f2f7]"], .sociality-shell header [class*="text-[#e8ecf4]"], .sociality-shell header [class*="text-[#e8ebf3]"] { color:#252833 !important; }
        .sociality-shell header [class*="text-[#aeb8c8]"], .sociality-shell header [class*="text-[#a1adbf]"], .sociality-shell header [class*="text-[#9ba8ba]"] { color:#727988 !important; }
        .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#171c26]"], .sociality-shell:not([data-page="Réels"]) aside [class*="bg-[#171c26]"] { background:#fff !important; }
        .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#222934]"], .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#202631]"], .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#1c222d]"], .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#131923]"], .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#141923]"], .sociality-shell:not([data-page="Réels"]) aside [class*="bg-[#222934]"] { background:#f0f1f4 !important; }
        .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#2b2442]"], .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#282432]"], .sociality-shell:not([data-page="Réels"]) main [class*="bg-[#29233f]"] { background:#eee9fb !important; }
        .sociality-shell:not([data-page="Réels"]) main [class*="border-[#343b48]"], .sociality-shell:not([data-page="Réels"]) main [class*="border-[#303743]"], .sociality-shell:not([data-page="Réels"]) main [class*="border-[#252c37]"], .sociality-shell:not([data-page="Réels"]) aside [class*="border-[#343b48]"] { border-color:#e3e5eb !important; }
        .sociality-shell:not([data-page="Réels"]) main [class*="text-[#e8ecf4]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#f0f2f7]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#e7eaf2]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#e8ebf3]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#c5cbd7]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#c0c7d4]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#aab5c5]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#aab4c4]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#a8b3c4]"] { color:#343845 !important; }
        .sociality-shell:not([data-page="Réels"]) main [class*="text-[#9daabc]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#9ba8ba]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#9eabbd]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#8f9bad]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#8290a4]"], .sociality-shell:not([data-page="Réels"]) main [class*="text-[#98a5b8]"], .sociality-shell:not([data-page="Réels"]) aside [class*="text-[#9daabc]"], .sociality-shell:not([data-page="Réels"]) aside [class*="text-[#aeb8c8]"] { color:#747b88 !important; }
        .sociality-shell:not([data-page="Réels"]) main input, .sociality-shell:not([data-page="Réels"]) main textarea, .sociality-shell:not([data-page="Réels"]) main select { color:#282c37 !important; }
        .sociality-shell:not([data-page="Réels"]) main input::placeholder, .sociality-shell:not([data-page="Réels"]) main textarea::placeholder { color:#9298a4 !important; }
        .sociality-shell main article { background:#fff !important; border-color:#e7e8ee !important; box-shadow:0 10px 30px rgba(32,35,47,.055) !important; }
        .sociality-shell .sociality-following-panel { background:linear-gradient(145deg,#26333d,#35434d) !important; border-color:#3a4852 !important; color:#fff !important; }
        .sociality-shell .sociality-following-panel [class*="text-white"] { color:#fff !important; }
        .sociality-shell .sociality-following-panel [class*="bg-white/5"] { background:rgba(255,255,255,.06) !important; }
        .sociality-shell [class*="bg-[#171c26]"]:has(video), .sociality-shell [class*="bg-[#17151f]"] { background:#12151b !important; }
        .sociality-shell [class*="text-[#a78bfa]"] { color:#8668dc; }
        .sociality-shell [class*="bg-[#a78bfa]"] { background:#9275e9 !important; }
        .sociality-shell [class*="focus:ring-violet"]:focus { --tw-ring-color:rgba(146,117,233,.25); }
        .sociality-shell nav[aria-label="Navigation principale"] { color:#4b5060 !important; }
        .sociality-shell nav[aria-label="Navigation principale"] [class*="text-white/55"], .sociality-shell nav[aria-label="Navigation principale"] [class*="text-white/60"] { color:#777d8b !important; }
        /* Canva concept alignment: clean feed, charcoal Following, immersive Reels, soft-lavender Messenger. */
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] { background:linear-gradient(180deg,#24313b 0%,#1e2933 100%) !important; color:#f8f9fc !important; }
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] header { background:rgba(31,43,53,.94) !important; border-color:rgba(255,255,255,.09) !important; }
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] nav[aria-label="Navigation principale"] { background:linear-gradient(145deg,rgba(38,51,61,.96),rgba(29,40,49,.94)) !important; border-color:rgba(255,255,255,.14) !important; color:#eef2f7 !important; box-shadow:0 18px 46px rgba(5,10,15,.34),inset 0 1px 0 rgba(255,255,255,.08) !important; }
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] nav[aria-label="Navigation principale"] [class*="text-[#777d8b]"], .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] nav[aria-label="Navigation principale"] [class*="text-[#4b5060]"] { color:#d1d8e0 !important; }
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] header [class*="text-[#f0f2f7]"], .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] header [class*="text-[#e8ecf4]"], .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] main [class*="text-[#f0f2f7]"], .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] main [class*="text-[#e8ecf4]"] { color:#f7f8fb !important; }
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] main [class*="text-[#a1adbf]"], .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] main [class*="text-[#9daabc]"], .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] main [class*="text-[#9ba8ba]"] { color:#b8c1cc !important; }
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] main > section:not(.sociality-following-panel) { background:rgba(255,255,255,.055) !important; border-color:rgba(255,255,255,.09) !important; box-shadow:none !important; }
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] main > section:not(.sociality-following-panel) h2 { color:#f7f8fb !important; }
        .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] main > section:not(.sociality-following-panel) button span { color:#d7dce4; }
        .sociality-shell[data-page="Messages"] main > section { border-color:#e8e6ef !important; background:#fff !important; box-shadow:0 12px 34px rgba(46,43,64,.055) !important; }
        .sociality-shell[data-page="Messages"] main > section aside { background:#fff !important; border-color:#eceaf1 !important; }
        .sociality-shell[data-page="Messages"] main > section aside > div:first-child { border-color:#eceaf1 !important; }
        .sociality-shell[data-page="Messages"] main > section aside button { border-color:#f0eef4 !important; }
        .sociality-shell[data-page="Messages"] main > section aside [class*="text-[#e7eaf2]"], .sociality-shell[data-page="Messages"] main > section aside [class*="text-[#c5cbd7]"] { color:#3d4351 !important; }
        .sociality-shell[data-page="Messages"] main > section aside [class*="text-[#9daabc]"], .sociality-shell[data-page="Messages"] main > section aside [class*="text-[#9ba8ba]"] { color:#858b99 !important; }
        .sociality-shell[data-page="Messages"] main > section > div:last-child { background:linear-gradient(145deg,#f6f3fb,#eceaf4) !important; }
        .sociality-shell[data-page="Messages"] main > section > div:last-child > div:first-child { background:rgba(255,255,255,.9) !important; border-color:#eae6f1 !important; }
        .sociality-shell[data-page="Messages"] main > section > div:last-child > div:first-child [class*="text-[#e8ecf4]"], .sociality-shell[data-page="Messages"] main > section > div:last-child > div:first-child [class*="text-[#f0f2f7]"] { color:#343947 !important; }
        .sociality-shell[data-page="Messages"] main > section > div:last-child > div:first-child [class*="text-[#a8b3c4]"] { color:#7d8290 !important; }
        .sociality-shell[data-page="Messages"] main > section > div:last-child [class*="bg-[#a78bfa]"] { background:#987ce7 !important; }
        .sociality-shell[data-page="Messages"] main > section > div:last-child [class*="text-[#c5cbd7]"] { color:#4d5260 !important; }
        .sociality-create-button { isolation:isolate; }
        .sociality-create-button::before { content:""; position:absolute; inset:-8px; z-index:-1; border-radius:50%; background:conic-gradient(from 210deg,rgba(255,255,255,0),rgba(255,255,255,.72),rgba(167,139,250,.62),rgba(255,255,255,0)); opacity:.55; filter:blur(9px); transition:opacity .25s ease,filter .25s ease; }
        .sociality-create-button:hover::before { opacity:1; filter:blur(12px); }
        .sociality-create-button::after { content:""; position:absolute; inset:2px; z-index:-1; border-radius:50%; border:1px solid rgba(255,255,255,.2); }
        .sociality-shell[data-page="Studio vidéo"] main { max-width:1180px; }
        .sociality-shell[data-page="Studio vidéo"] main > section { background:transparent !important; }
        .sociality-shell[data-page="Studio vidéo"] input[type="file"] { cursor:pointer; }
        @media (max-width:640px) { .sociality-create-button { height:64px; width:64px; border-radius:50%; } }
        .sociality-shell[data-page="Réels"] { position:relative; height:100dvh; min-height:100dvh; overflow:hidden; padding:0 !important; background:#05060a !important; color:#fff !important; }
        .sociality-shell[data-page="Réels"] > header { display:none !important; }
        .sociality-shell[data-page="Réels"] main { height:100%; width:100%; color:#fff !important; padding:0 !important; }
        .sociality-shell[data-page="Réels"] .reels-page-layout { overscroll-behavior:none; }
        .sociality-shell[data-page="Réels"] .reels-fullscreen { box-shadow:0 0 90px rgba(0,0,0,.45); }
        .sociality-shell[data-page="Réels"] .reels-snap-feed { height:100dvh; scrollbar-width:none; scroll-snap-type:y mandatory; overscroll-behavior-y:contain; }
        .sociality-shell[data-page="Réels"] .reels-snap-feed::-webkit-scrollbar, .sociality-shell[data-page="Réels"] .reels-category-rail::-webkit-scrollbar { display:none; }
        .sociality-shell[data-page="Réels"] .reel-canvas-card { isolation:isolate; background:transparent !important; }
        .sociality-shell[data-page="Réels"] .reels-fullscreen { background-color:#090b12; background-size:cover; background-position:center; }
        .sociality-shell[data-page="Réels"] .reels-snap-feed { background:transparent; }
        .sociality-shell[data-page="Réels"] .reel-media-frame { border:1px solid rgba(255,255,255,.18); background:rgba(13,15,23,.42); }
        .sociality-shell[data-page="Réels"] .reel-media-shade { pointer-events:none; }
        .sociality-shell[data-page="Réels"] .reel-backdrop { animation:reelBackdropDrift 18s ease-in-out infinite alternate; }
        .sociality-shell[data-page="Réels"] nav[aria-label="Navigation principale"] { bottom:max(10px,env(safe-area-inset-bottom)) !important; border-color:rgba(255,255,255,.16) !important; background:rgba(20,22,30,.66) !important; color:#f7f7fb !important; box-shadow:0 16px 50px rgba(0,0,0,.46),inset 0 1px 0 rgba(255,255,255,.12) !important; backdrop-filter:blur(28px) saturate(145%) !important; }
        .sociality-shell[data-page="Réels"] nav[aria-label="Navigation principale"] [class*="text-[#777d8b]"], .sociality-shell[data-page="Réels"] nav[aria-label="Navigation principale"] [class*="text-[#4b5060]"] { color:rgba(255,255,255,.72) !important; }
        .sociality-shell[data-page="Réels"] nav[aria-label="Navigation principale"] [class*="bg-[#ece8fb]"] { background:rgba(255,255,255,.12) !important; box-shadow:inset 0 0 0 1px rgba(255,255,255,.12) !important; }
        .sociality-shell[data-page="Réels"] nav[aria-label="Navigation principale"] [class*="text-[#3b354d]"] { color:#fff !important; }
        .sociality-shell[data-page="Réels"] nav[aria-label="Navigation principale"] button[aria-label="Créer sur SOCIALITY"] { border-color:rgba(255,255,255,.7) !important; }
        @keyframes reelBackdropDrift { from { transform:scale(1.02); } to { transform:scale(1.09); } }
        .reel-canvas-card { isolation:isolate; }
        .profile-canvas-card { color:#e8ecf4; }
        @media (max-width:640px) {
          .sociality-shell[data-page="Réels"] { padding-bottom:0 !important; }
          .sociality-shell[data-page="Réels"] .reels-fullscreen, .sociality-shell[data-page="Réels"] .reels-snap-feed, .sociality-shell[data-page="Réels"] .reel-canvas-card { width:100vw; max-width:100vw; height:100dvh; min-height:100dvh; border-radius:0; }
          .sociality-shell[data-page="Réels"] .reel-media-frame, .sociality-shell[data-page="Réels"] .reel-media-shade { left:10px; right:10px; width:auto; border-radius:24px; }
          .sociality-shell[data-page="Accueil"][data-feed="Abonnements"] { background:#22303a !important; }
        }
        @media (max-width: 640px) { .sociality-shell { padding-bottom:112px !important; } .sociality-shell header > div { height:60px !important; } .sociality-shell main { padding-bottom:8px; } }
      `}</style>
      <style jsx global>{`
        .sociality-shell { isolation:isolate; }
        .sociality-wallpaper-layer { position:fixed; inset:0; z-index:-1; overflow:hidden; pointer-events:none; }
        .sociality-wallpaper-layer > img, .sociality-wallpaper-layer > video { width:100%; height:100%; object-fit:cover; }
        .sociality-shell[data-wallpaper-media="image"], .sociality-shell[data-wallpaper-media="video"] { background-image:none !important; background-color:transparent !important; }
        .sociality-shell[data-wallpaper-style="design"] { background-image:none !important; background-color:transparent !important; }
        .sociality-shell:not([data-page="Réels"]) header,
        .sociality-shell:not([data-page="Réels"]) nav[aria-label="Navigation principale"] { backdrop-filter:blur(24px) saturate(145%); }
        .sociality-shell:not([data-page="Réels"]) main [class*="rounded-"][class*="border-"]:not(button) { backdrop-filter:blur(16px) saturate(125%); }

        /* Light wallpaper: cards become pearl-glass instead of keeping dark blocks. */
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) { color:#252833 !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) header { background:rgba(250,251,253,.82) !important; border-color:rgba(45,52,68,.12) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#171c26]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#10151e]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#222934]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#1c222d]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#191e28]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#1a1f29]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#171923]"] { background:var(--adaptive-surface) !important; border-color:var(--adaptive-border) !important; box-shadow:0 12px 34px rgba(45,52,68,.08),inset 0 1px 0 rgba(255,255,255,.72) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#f0f2f7]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#e8ecf4]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#e7eaf2]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#c5cbd7]"] { color:var(--adaptive-ink) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#9daabc]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#9ba8ba]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#a1adbf]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#91a0b3]"] { color:var(--adaptive-muted) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main input:not([type="range"]),
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main textarea,
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main select { background:rgba(255,255,255,.76) !important; color:#252833 !important; border-color:rgba(45,52,68,.13) !important; }

        /* Dark wallpaper: all pale cards, fields and typography flip to a matching night-glass skin. */
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) { color:#f4f6fb !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) header { background:rgba(12,16,25,.78) !important; border-color:var(--adaptive-border) !important; box-shadow:0 10px 34px rgba(0,0,0,.22) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) nav[aria-label="Navigation principale"] { background:rgba(15,20,30,.78) !important; border-color:var(--adaptive-border) !important; color:#f4f6fb !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-white"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#fff"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#f"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#e"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#ece"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#faf"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#f5"] { background:var(--adaptive-surface) !important; border-color:var(--adaptive-border) !important; color:var(--adaptive-ink) !important; box-shadow:0 14px 38px rgba(0,0,0,.22),inset 0 1px 0 rgba(255,255,255,.06) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#252833]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#292d38]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#303441]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#343947]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#3d4351]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#4d5260]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#4b5060]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#727988]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#777d8b]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#858b99]"] { color:var(--adaptive-ink) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#7a808d]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#858b99]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#98a5b8]"] { color:var(--adaptive-muted) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main input:not([type="range"]),
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main textarea,
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main select { background:rgba(10,14,23,.72) !important; color:#f4f6fb !important; border-color:var(--adaptive-border) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main input::placeholder,
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main textarea::placeholder { color:#9ba7ba !important; }
        .sociality-shell[data-page="Réels"] .sociality-wallpaper-layer { display:none; }
        @media (prefers-reduced-motion:reduce) { .sociality-wallpaper-layer video { display:none; } }
      `}</style>
      <style jsx global>{`
        /* SOCIALITY V9 — monochrome crown identity, real LED edges and full-screen Reels. */
        html, body { min-height:100%; background:#050505 !important; }
        html[data-sociality-theme="light"], html[data-sociality-theme="light"] body { background:#fff !important; color:#191919 !important; color-scheme:light; }
        html[data-sociality-theme="dark"], html[data-sociality-theme="dark"] body { background:#050505 !important; color:#f7f7f7 !important; color-scheme:dark; }
        body::before, body::after { display:none !important; }
        .sociality-shell { position:relative; min-height:100dvh; background:#050505 !important; background-image:none !important; color:#f7f7f7 !important; transition:background-color .35s ease,color .35s ease; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]):not([data-wallpaper-style="design"]):not([data-wallpaper-style="custom"]) { background:#fff !important; background-image:none !important; color:#191919 !important; }
        .sociality-shell[data-wallpaper-style="design"], .sociality-shell[data-wallpaper-style="custom"] { background:transparent !important; background-image:none !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]):not([data-wallpaper-style="design"]):not([data-wallpaper-style="custom"]) { background:#050505 !important; background-image:none !important; color:#f7f7f7 !important; }
        .sociality-shell:not([data-page="Réels"]):not([data-wallpaper-style="design"]):not([data-wallpaper-style="custom"]) .sociality-wallpaper-layer { display:none !important; }
        .sociality-global-wallpaper { position:fixed; inset:0; z-index:0; overflow:hidden; pointer-events:none; background-position:center center; background-repeat:no-repeat; background-size:cover; }
        .sociality-shell > div.mx-auto { position:relative; z-index:1; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) header { background:rgba(7,7,7,.88) !important; border-color:rgba(255,255,255,.12) !important; color:#f7f7f7 !important; box-shadow:0 10px 35px rgba(0,0,0,.32) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) header { background:rgba(255,255,255,.9) !important; border-color:rgba(0,0,0,.1) !important; color:#171717 !important; box-shadow:0 10px 35px rgba(0,0,0,.06) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) header input { color:#fff !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) header input { color:#171717 !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main section, .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main article, .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) aside section { background-color:rgba(17,17,17,.86) !important; border-color:rgba(255,255,255,.12) !important; box-shadow:0 14px 34px rgba(0,0,0,.22) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-white"], .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) aside [class*="bg-white"] { background:rgba(18,18,18,.92) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#292d38]"], .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#343845]"], .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#252833]"] { color:#f5f5f5 !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#737988]"], .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#777d89]"], .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#747b88]"] { color:#a7a7a7 !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main input, .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main textarea, .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main select { background:#171717 !important; color:#f5f5f5 !important; border-color:rgba(255,255,255,.14) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main input::placeholder, .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main textarea::placeholder { color:#929292 !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main section, .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main article, .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) aside section { background-color:rgba(255,255,255,.9) !important; border-color:rgba(0,0,0,.1) !important; box-shadow:0 12px 32px rgba(0,0,0,.055) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#171c26]"], .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#10151e]"], .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#222934]"], .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#202631]"] { background:rgba(244,244,244,.88) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#e8ecf4]"], .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#f0f2f7]"], .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#c5cbd7]"] { color:#202020 !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main input, .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main textarea, .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main select { background:rgba(255,255,255,.94) !important; color:#1a1a1a !important; border-color:rgba(0,0,0,.14) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) nav[aria-label="Navigation principale"] { background:rgba(255,255,255,.92) !important; color:#202020 !important; border-color:rgba(0,0,0,.12) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) nav[aria-label="Navigation principale"] { background:rgba(14,14,14,.92) !important; color:#f7f7f7 !important; border-color:rgba(255,255,255,.15) !important; }
        .sociality-shell button { transition:transform .18s ease,filter .18s ease,box-shadow .22s ease,border-color .22s ease; }
        .sociality-shell button:active { transform:scale(.955); filter:brightness(1.12); }
        .sociality-shell button:focus-visible { outline:2px solid var(--led-color,#d7e4ff); outline-offset:3px; box-shadow:0 0 0 4px color-mix(in srgb,var(--led-color,#d7e4ff) 20%,transparent); }
        .sociality-shell button[class*="border"]:hover { border-color:color-mix(in srgb,var(--led-color,#d7e4ff) 65%,transparent) !important; box-shadow:0 0 0 1px color-mix(in srgb,var(--led-color,#d7e4ff) 22%,transparent),0 0 18px color-mix(in srgb,var(--led-color,#d7e4ff) 18%,transparent); }
        .sociality-shell::after { content:""; position:fixed; inset:2px; z-index:110; pointer-events:none; border:1px solid color-mix(in srgb,var(--led-color,#d7e4ff) 72%,transparent); box-shadow:inset 0 0 13px color-mix(in srgb,var(--led-color,#d7e4ff) calc(var(--led-strength,.62)*38%),transparent),inset 0 0 44px color-mix(in srgb,var(--led-color,#d7e4ff) calc(var(--led-strength,.62)*21%),transparent),0 0 22px color-mix(in srgb,var(--led-color,#d7e4ff) 18%,transparent); opacity:var(--led-opacity,1); animation:socialityLedPulse 3.4s ease-in-out infinite; }
        .sociality-shell::before { content:""; position:fixed; inset:11px; z-index:109; pointer-events:none; border:1px solid color-mix(in srgb,var(--led-color,#d7e4ff) 28%,transparent); border-radius:12px; box-shadow:inset 0 0 18px color-mix(in srgb,var(--led-color,#d7e4ff) 9%,transparent),0 0 22px color-mix(in srgb,var(--led-color,#d7e4ff) 10%,transparent); opacity:calc(var(--led-opacity,1)*.72); animation:socialityLedBreath 5s ease-in-out infinite; }
        @keyframes socialityLedPulse { 0%,100% { opacity:calc(var(--led-opacity,1)*.72); filter:brightness(.85); } 50% { opacity:var(--led-opacity,1); filter:brightness(1.35); } }
        @keyframes socialityLedBreath { 0%,100% { opacity:calc(var(--led-opacity,1)*.42); } 50% { opacity:calc(var(--led-opacity,1)*.9); } }
        .sociality-shell[data-focus-mode="on"] header button[aria-label="Notifications"] { opacity:.25; pointer-events:none; }
        .sociality-shell[data-focus-mode="on"] nav[aria-label="Navigation principale"] { opacity:.28; filter:grayscale(1); }
        .sociality-shell[data-page="Réels"] { position:fixed !important; inset:0 !important; width:100vw !important; height:100dvh !important; min-height:100dvh !important; overflow:hidden !important; padding:0 !important; margin:0 !important; background:#050505 !important; }
        .sociality-shell[data-page="Réels"] .reels-page-layout { position:fixed !important; inset:0 !important; width:100vw !important; height:100dvh !important; min-height:100dvh !important; }
        .sociality-shell[data-page="Réels"] .reels-fullscreen { width:100vw !important; max-width:none !important; height:100dvh !important; min-height:100dvh !important; margin:0 !important; border-radius:0 !important; }
        .sociality-shell[data-page="Réels"] .reels-snap-feed, .sociality-shell[data-page="Réels"] .reel-canvas-card { width:100vw !important; max-width:none !important; height:100dvh !important; min-height:100dvh !important; border-radius:0 !important; }
        .sociality-shell[data-page="Réels"] .reel-media-frame, .sociality-shell[data-page="Réels"] .reel-media-shade { inset:0 !important; width:100% !important; height:100% !important; max-height:none !important; bottom:0 !important; border-radius:0 !important; }
        .sociality-shell[data-page="Réels"] nav[aria-label="Navigation principale"] { display:none !important; }
        .sociality-shell[data-page="Réels"] .reels-topbar { padding-left:max(14px,env(safe-area-inset-left)) !important; padding-right:max(14px,env(safe-area-inset-right)) !important; }
        .sociality-dock { -webkit-backdrop-filter:blur(32px) saturate(155%); backdrop-filter:blur(32px) saturate(155%); }
        .sociality-dock::before { content:""; position:absolute; inset:1px; border-radius:inherit; pointer-events:none; border:1px solid rgba(255,255,255,.11); }
        .sociality-shell[data-visual-tone="light"] .sociality-dock { background:linear-gradient(135deg,rgba(82,86,94,.26),rgba(150,153,160,.2)) !important; border-color:rgba(0,0,0,.1) !important; color:#17181b !important; box-shadow:0 14px 42px rgba(20,22,26,.13),inset 0 1px 0 rgba(255,255,255,.42) !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-dock button:not(:nth-child(3)) { color:rgba(20,22,26,.62); }
        .sociality-shell[data-visual-tone="light"] .sociality-dock button[aria-current="page"] { background:rgba(0,0,0,.08); color:#111 !important; }
        .sociality-shell[data-page="Réels"] .sociality-dock { display:none !important; }
        @media (prefers-reduced-motion:reduce) { .sociality-shell::before,.sociality-shell::after { animation:none !important; } .sociality-shell button { transition:none !important; } }
      `}</style>
      <style jsx global>{`
        /* V15: message surfaces now follow the selected site theme consistently. */
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] .sociality-chat-history { background:#080808 !important; color:#f4f4f4 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] .sociality-chat-history { background:#f1f2f4 !important; color:#1b1b1b !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] .sociality-chat-history [class*="bg-[#171c26]"] { background:#fff !important; border-color:rgba(0,0,0,.10) !important; color:#171717 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] .sociality-chat-history [class*="text-[#c5cbd7]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] .sociality-chat-history [class*="text-[#9daabc]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] .sociality-chat-history [class*="text-[#9ba8ba]"] { color:#555b66 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] .sociality-chat-history [class*="bg-[#171c26]"] { background:#1d1d1f !important; color:#f1f1f1 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] .sociality-chat-history [class*="text-[#9daabc]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] .sociality-chat-history [class*="text-[#9ba8ba]"] { color:#a7a7ad !important; }
        /* V13: deterministic message surfaces. Do not let legacy light-only chat styles override the active theme. */
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:first-of-type,
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) {
          background:#0a0a0b !important; background-image:none !important; border-color:rgba(255,255,255,.11) !important;
          box-shadow:0 18px 48px rgba(0,0,0,.34) !important; color:#f5f5f5 !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:first-of-type h2,
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:first-of-type span,
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) h2,
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) b { color:#f3f3f4 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:first-of-type [class*="text-[#b0b8c8]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:first-of-type [class*="text-[#a78bfa]"] { color:#c7b8ff !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside {
          background:#0c0c0d !important; border-color:#252529 !important; color:#f4f4f5 !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside > div:first-child {
          background:#0c0c0d !important; border-color:#27272b !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside > div:first-child [class*="bg-[#202631]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside input {
          background:#18181b !important; color:#f4f4f5 !important; border-color:#333338 !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside button {
          color:#b8b8c0 !important; border-color:#242429 !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside button[class*="bg-[#eee9fb]"] {
          background:#29252f !important; color:#e6dcff !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside button[class*="bg-[#9475e8]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside button[class*="bg-[#a78bfa]"] { color:#fff !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside [class*="text-[#e7eaf2]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside [class*="text-[#c5cbd7]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside [class*="text-[#b0b8c8]"] { color:#e7e7eb !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside [class*="text-[#9daabc]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside [class*="text-[#9ba8ba]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > aside small { color:#92929b !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child {
          background:#080809 !important; color:#f5f5f5 !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:first-child {
          background:#101012 !important; border-color:#29292e !important; color:#f5f5f5 !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:nth-child(2) {
          background:#080809 !important; background-image:none !important; color:#f1f1f3 !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:nth-child(2) > div > div[class*="bg-[#171c26]"] {
          background:#202024 !important; color:#f1f1f3 !important; border-color:#35353b !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:nth-child(2) > div > div[class*="bg-[#222934]"] {
          background:#202024 !important; color:#e6e6ea !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:nth-child(2) p,
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:nth-child(2) span { color:#e7e7eb; }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:nth-child(3) {
          background:#101012 !important; border-color:#29292e !important; color:#eeeeef !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:nth-child(3) input {
          background:#202024 !important; color:#f4f4f5 !important; border:1px solid #38383e !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="dark"] main > section:nth-of-type(2) > div:last-child > div:nth-child(3) input::placeholder { color:#8f8f98 !important; }

        /* Matching light theme, with its own readable surfaces and message bubbles. */
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:first-of-type,
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) {
          background:#fff !important; border-color:#e5e5e9 !important; color:#202024 !important;
        }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > aside,
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > aside > div:first-child { background:#fff !important; border-color:#e7e7eb !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > aside input,
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > aside [class*="bg-[#202631]"] { background:#f4f4f6 !important; color:#242429 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > aside [class*="text-[#e7eaf2]"],
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > aside [class*="text-[#c5cbd7]"] { color:#303039 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > div:last-child { background:#f5f5f7 !important; color:#202024 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > div:last-child > div:first-child,
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > div:last-child > div:nth-child(3) { background:#fff !important; border-color:#e6e6eb !important; color:#202024 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > div:last-child > div:nth-child(2) { background:#f4f4f7 !important; background-image:none !important; color:#202024 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > div:last-child > div:nth-child(2) > div > div[class*="bg-[#171c26]"] { background:#fff !important; color:#292932 !important; border-color:#e2e2e8 !important; }
        .sociality-shell[data-page="Messages"][data-visual-tone="light"] main > section:nth-of-type(2) > div:last-child > div:nth-child(3) input { background:#f4f4f6 !important; color:#25252b !important; border-color:#dedee5 !important; }

        /* SOCIALITY BÊTA 1 — les Notes restent graphite, même si une ancienne règle claire cible le dernier bloc de Messages. */
        .sociality-shell[data-page="Messages"] main > section.sociality-notes-panel {
          background:#10151d !important; background-image:none !important; color:#f1f4f8 !important;
          border-color:#303846 !important; box-shadow:0 12px 32px rgba(0,0,0,.28) !important;
        }
        .sociality-shell[data-page="Messages"] main > section.sociality-notes-panel > .sociality-note-strip {
          background:#0d1219 !important; background-image:none !important; color:#e8edf5 !important;
          border:0 !important; border-radius:16px !important; min-height:0 !important;
        }
        .sociality-shell[data-page="Messages"] main > section.sociality-notes-panel .sociality-note-card {
          display:flex !important; flex:0 0 76px !important; width:76px !important; min-width:76px !important; max-width:76px !important;
          min-height:94px !important; height:auto !important; padding:8px 5px !important; gap:8px !important;
          border:1px solid rgba(255,255,255,.09) !important; border-radius:16px !important;
          background:#171e29 !important; background-image:none !important; color:#e8edf5 !important;
          box-shadow:0 5px 14px rgba(0,0,0,.18) !important; overflow:hidden !important;
        }
        .sociality-shell[data-page="Messages"] main > section.sociality-notes-panel .sociality-note-card > span:last-child {
          display:block !important; max-width:66px !important; width:100% !important; color:#b8c3d2 !important; text-align:center !important;
        }
        .sociality-shell[data-page="Messages"] main > section.sociality-notes-panel .sociality-note-card > span.relative { flex:0 0 56px !important; width:56px !important; max-width:56px !important; }
        .sociality-shell[data-page="Messages"] main > section.sociality-notes-panel .sociality-note-add {
          background:rgba(167,139,250,.10) !important; border-color:rgba(167,139,250,.25) !important; color:#d1c5ff !important;
        }

        /* A precise, circular crowned creation button — symbol only, no caption beneath. */
        .sociality-create-button { border-radius:50% !important; width:68px !important; height:68px !important; aspect-ratio:1/1; }
        .sociality-create-button::before, .sociality-create-button::after { border-radius:50% !important; }
        .sociality-create-button svg { width:43px; height:43px; }
        .sociality-dock .sociality-create-button + span { display:none !important; }
        @media (max-width:640px) { .sociality-create-button { width:64px !important; height:64px !important; } }
        @media (prefers-reduced-motion:reduce) { .sociality-create-button { transition:none !important; } }
      `}</style>
      <style jsx global>{`
        /* V14 theme repair: consistent contrast across every main section and premium surface. */
        .sociality-shell[data-visual-tone="dark"] { --ui-page:#050505; --ui-surface:#101012; --ui-raised:#19191d; --ui-text:#f5f5f7; --ui-muted:#a1a1aa; --ui-border:rgba(255,255,255,.11); color:#f5f5f7 !important; }
        .sociality-shell[data-visual-tone="light"] { --ui-page:#f7f7f9; --ui-surface:#fff; --ui-raised:#f0f1f4; --ui-text:#202027; --ui-muted:#686b75; --ui-border:rgba(20,20,25,.12); color:#202027 !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) { background:#050505 !important; background-image:none !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) { background:#f7f7f9 !important; background-image:none !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main > section:not(.sociality-following-panel),
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main article:not(.reel-canvas-card),
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main aside > section { background-color:var(--ui-surface) !important; border-color:var(--ui-border) !important; color:var(--ui-text) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-white"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#faf"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#f"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="bg-[#e"] { background:var(--ui-raised) !important; border-color:var(--ui-border) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#292d38]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#303441]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#343845]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#252833]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#4b5060]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#555b69]"] { color:var(--ui-text) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#737988]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#777d89]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#858b99]"],
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main [class*="text-[#747b88]"] { color:var(--ui-muted) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main input:not([type="range"]),
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main textarea,
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main select { background:#17171b !important; color:#f5f5f7 !important; border-color:var(--ui-border) !important; }
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main input::placeholder,
        .sociality-shell[data-visual-tone="dark"]:not([data-page="Réels"]) main textarea::placeholder { color:#92929a !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main > section:not(.sociality-following-panel),
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main article:not(.reel-canvas-card),
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main aside > section { background-color:var(--ui-surface) !important; border-color:var(--ui-border) !important; color:var(--ui-text) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#171c26]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#10151e]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#202631]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="bg-[#222934]"] { background:#f0f1f4 !important; border-color:var(--ui-border) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#f0f2f7]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#e8ecf4]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#e7eaf2]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#c5cbd7]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-white/70"] { color:var(--ui-text) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#9daabc]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#9ba8ba]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#aeb8c8]"],
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main [class*="text-[#8f9bad]"] { color:var(--ui-muted) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main input:not([type="range"]),
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main textarea,
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main select { background:#fff !important; color:#202027 !important; border-color:var(--ui-border) !important; }
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main input::placeholder,
        .sociality-shell[data-visual-tone="light"]:not([data-page="Réels"]) main textarea::placeholder { color:#777b86 !important; }
        .sociality-shell[data-visual-tone="light"] header { background:rgba(255,255,255,.88) !important; color:#202027 !important; border-color:var(--ui-border) !important; }
        .sociality-shell[data-visual-tone="dark"] header { background:rgba(5,5,6,.9) !important; color:#f5f5f7 !important; border-color:var(--ui-border) !important; }
        .sociality-shell[data-visual-tone="dark"] main [class*="text-[#f0f2f7]"], .sociality-shell[data-visual-tone="dark"] main [class*="text-[#e8ecf4]"], .sociality-shell[data-visual-tone="dark"] main [class*="text-[#c5cbd7]"], .sociality-shell[data-visual-tone="dark"] main [class*="text-white/70"] { color:#f2f2f5 !important; }
        .sociality-shell[data-visual-tone="dark"] main [class*="text-[#9daabc]"], .sociality-shell[data-visual-tone="dark"] main [class*="text-[#9ba8ba]"], .sociality-shell[data-visual-tone="dark"] main [class*="text-[#8f9bad]"], .sociality-shell[data-visual-tone="dark"] main [class*="text-[#aeb8c8]"] { color:#a1a1aa !important; }
        .sociality-shell[data-visual-tone="light"] main > :not(.sociality-premium-hero):not(.sociality-creator-premium):not(.sociality-following-panel) [class*="text-white/70"], .sociality-shell[data-visual-tone="light"] main > :not(.sociality-premium-hero):not(.sociality-creator-premium):not(.sociality-following-panel) [class*="text-white/60"], .sociality-shell[data-visual-tone="light"] main > :not(.sociality-premium-hero):not(.sociality-creator-premium):not(.sociality-following-panel) [class*="text-white/55"] { color:#545762 !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-page-badge { color:#34343b !important; background:#f0f1f4 !important; border-color:rgba(20,20,25,.12) !important; }
        .sociality-shell[data-visual-tone="light"] main [class*="text-[#aab5c5]"], .sociality-shell[data-visual-tone="light"] main [class*="text-[#a1adbf]"], .sociality-shell[data-visual-tone="light"] main [class*="text-[#98a5b8]"], .sociality-shell[data-visual-tone="light"] main [class*="text-[#8793a5]"] { color:#666b75 !important; }
        .sociality-shell[data-visual-tone="light"] main [class*="border-[#343b48]"], .sociality-shell[data-visual-tone="light"] main [class*="border-[#303743]"] { border-color:rgba(30,32,40,.13) !important; }
        .sociality-shell[data-visual-tone="light"] main [class*="bg-[#171c26]"], .sociality-shell[data-visual-tone="light"] main [class*="bg-[#10151e]"], .sociality-shell[data-visual-tone="light"] main [class*="bg-[#202631]"], .sociality-shell[data-visual-tone="light"] main [class*="bg-[#222934]"] { background-color:#f0f1f4 !important; }
        .sociality-shell[data-visual-tone="light"] main button[class*="bg-[#171c26]"], .sociality-shell[data-visual-tone="light"] main button[class*="bg-[#10151e]"], .sociality-shell[data-visual-tone="light"] main button[class*="bg-[#202631]"], .sociality-shell[data-visual-tone="light"] main button[class*="bg-[#222934]"] { color:#252833 !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-feature,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-offer { background:#fff !important; border-color:rgba(20,20,25,.12) !important; color:#202027 !important; }
        .sociality-shell[data-visual-tone="light"][data-page="Sociality Premium"] main > div:first-child > span { color:#34343b !important; background:#f0f1f4 !important; border-color:rgba(20,20,25,.12) !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-feature > span { background:#202027 !important; border-color:#202027 !important; color:#fff !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-feature > span svg { color:#fff !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table > div:nth-child(2) span { color:#555b65 !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table > div:not(:nth-child(2)) span:first-child { color:#202027 !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table > div:not(:nth-child(2)) span:nth-child(2) { color:#666b75 !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table > div:not(:nth-child(2)) span:nth-child(3) { color:#202027 !important; font-weight:800; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-feature h3,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table h3,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table span,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-offer h3 { color:#202027 !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-feature p,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table p,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table .text-white\/45,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-offer p { color:#686b75 !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table > div { border-color:rgba(20,20,25,.1) !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-table > div:nth-child(2) { background:#f0f1f4 !important; }
        .sociality-shell[data-visual-tone="light"] .sociality-premium-offer button { background:#202027 !important; color:#fff !important; }
        .sociality-premium-hero { background:radial-gradient(circle at 78% 15%,rgba(255,255,255,.14),transparent 28%),linear-gradient(125deg,#0b0b0c,#242427 52%,#09090a) !important; color:#fff !important; }
        .sociality-premium-hero * { color:inherit; }
        .sociality-premium-hero .text-white\/55 { color:rgba(255,255,255,.55) !important; }
        .sociality-premium-hero button { background:#fff !important; color:#09090a !important; }
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-feature,
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-table,
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-offer { background:#111113 !important; border-color:rgba(255,255,255,.1) !important; color:#f5f5f7 !important; }
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-feature h3,
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-table h3,
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-table span,
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-offer h3 { color:#f5f5f7 !important; }
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-feature p,
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-table p,
        .sociality-shell[data-visual-tone="dark"] .sociality-premium-offer p { color:#a1a1aa !important; }
        .sociality-shell[data-page="Accueil"] main > div:first-child { margin-top:0 !important; }
        .sociality-shell[data-page="Accueil"] main { padding-top:8px !important; }
        .sociality-creator-premium { box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 14px 40px rgba(0,0,0,.12); }
        @media (prefers-reduced-motion:no-preference) {
          .sociality-premium-feature { transition:transform .22s ease,border-color .22s ease,box-shadow .22s ease; }
          .sociality-premium-feature:hover { transform:translateY(-3px); border-color:rgba(255,255,255,.25) !important; box-shadow:0 18px 40px rgba(0,0,0,.12); }
        }
      `}</style>
      <style jsx global>{`
        /* SOCIALITY V17 · central theme tokens. Only visual properties change between themes. */
        html[data-sociality-theme="dark"] {
          color-scheme:dark; --ft-page:#080808; --ft-surface:#111111; --ft-card:#171717; --ft-border:#262626;
          --ft-text:#ffffff; --ft-muted:#a1a1aa; --ft-input:#111111; --ft-glass:rgba(8,8,8,.76);
          --ft-glass-edge:rgba(255,255,255,.12); --ft-glass-shadow:0 18px 48px rgba(0,0,0,.34);
        }
        html[data-sociality-theme="light"] {
          color-scheme:light; --ft-page:#fafafa; --ft-surface:#ffffff; --ft-card:#ffffff; --ft-border:#e5e5e5;
          --ft-text:#171717; --ft-muted:#737373; --ft-input:#ffffff; --ft-glass:rgba(255,255,255,.78);
          --ft-glass-edge:rgba(23,23,23,.10); --ft-glass-shadow:0 16px 42px rgba(23,23,23,.10);
        }
        html[data-sociality-theme] body { background:var(--ft-page)!important; color:var(--ft-text)!important; color-scheme:inherit; transition:background-color .22s ease,color .22s ease; }
        .sociality-shell[data-visual-tone="dark"] {
          --ui-page:#080808; --ui-surface:#111111; --ui-raised:#171717; --ui-text:#ffffff; --ui-muted:#a1a1aa; --ui-border:#262626;
          background-color:#080808!important; background-image:var(--sociality-wallpaper)!important; color:#fff!important;
        }
        .sociality-shell[data-visual-tone="light"] {
          --ui-page:#fafafa; --ui-surface:#fff; --ui-raised:#fff; --ui-text:#171717; --ui-muted:#737373; --ui-border:#e5e5e5;
          background-color:#fafafa!important; background-image:var(--sociality-wallpaper)!important; color:#171717!important;
        }
        .sociality-shell[data-page="Réels"] { --ui-page:#080808; --ui-surface:#111; --ui-raised:#171717; --ui-text:#fff; --ui-muted:#a1a1aa; --ui-border:#262626; }
        .sociality-shell[data-visual-tone="dark"][data-wallpaper-style="city"],.sociality-shell[data-visual-tone="light"][data-wallpaper-style="city"],.sociality-shell[data-visual-tone="dark"][data-wallpaper-style="night"],.sociality-shell[data-visual-tone="light"][data-wallpaper-style="night"] { background-image:var(--sociality-wallpaper)!important; background-size:cover!important; background-position:center bottom!important; background-repeat:no-repeat!important; background-attachment:fixed!important; }
        /* Normalize recurring legacy surfaces outside main as well (menus, dialogs, panels). */
        .sociality-shell[data-visual-tone="dark"] :is([class~="bg-[#171c26]"],[class~="bg-[#10151e]"],[class~="bg-[#202631]"],[class~="bg-[#222934]"],[class~="bg-[#1c222d]"],[class~="bg-[#1a1f29]"],[class~="bg-[#191e28]"]) { background-color:#111!important; border-color:#262626!important; }
        .sociality-shell[data-visual-tone="light"] :is([class~="bg-[#171c26]"],[class~="bg-[#10151e]"],[class~="bg-[#202631]"],[class~="bg-[#222934]"],[class~="bg-[#1c222d]"],[class~="bg-[#1a1f29]"],[class~="bg-[#191e28]"]) { background-color:#fff!important; border-color:#e5e5e5!important; }
        .sociality-shell[data-visual-tone="dark"] :is([class~="text-[#292d38]"],[class~="text-[#303441]"],[class~="text-[#343845]"],[class~="text-[#252833]"],[class~="text-[#4b5060]"]) { color:#fff!important; }
        .sociality-shell[data-visual-tone="light"] :is([class~="text-[#e8ecf4]"],[class~="text-[#e7eaf2]"],[class~="text-[#f0f2f7]"],[class~="text-[#c5cbd7]"],[class~="text-[#d4cdea]"]) { color:#171717!important; }
        .sociality-shell[data-visual-tone="dark"] :is([class~="text-[#9daabc]"],[class~="text-[#9ba8ba]"],[class~="text-[#aeb8c8]"],[class~="text-[#8f9bad]"]) { color:#a1a1aa!important; }
        .sociality-shell[data-visual-tone="light"] :is([class~="text-[#9daabc]"],[class~="text-[#9ba8ba]"],[class~="text-[#aeb8c8]"],[class~="text-[#8f9bad]"]) { color:#737373!important; }
        .sociality-shell[data-visual-tone="light"] header :is([class*="text-white"],[class*="text-[#e8ecf4]"],[class*="text-[#f0f2f7]"],[class*="text-[#aeb8c8]"]) { color:#171717!important; }
        .sociality-shell[data-visual-tone="dark"] header :is([class*="text-[#252833]"],[class*="text-[#343845]"]) { color:#fff!important; }
        .sociality-shell[data-visual-tone="dark"] .sociality-shell-card { background:#111!important; border-color:#262626!important; color:#fff!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-shell-card { background:#fff!important; border-color:#e5e5e5!important; color:#171717!important; }
        /* A dimmer, user-controlled LED edge keeps it atmospheric rather than distracting. */
        .sociality-shell::after { opacity:calc(var(--led-opacity,1)*.66)!important; }
        .sociality-shell::before { opacity:calc(var(--led-opacity,1)*.34)!important; }
        body::after { opacity:calc(var(--led-opacity,1)*.42)!important; }
        body::before { opacity:calc(var(--led-opacity,1)*.24)!important; }
        .algo-face[data-motion="reduced"] .algo-face-eye { animation-duration:9s!important; }
        .algo-face[data-motion="off"] .algo-face-eye,.algo-face[data-motion="off"] .algo-face-mouth { animation:none!important; transition:none!important; }
        /* Finish migration of legacy hard-coded palettes on every non-Reels screen. */
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="dark"] :is([class~="bg-white"],[class~="bg-[#fff]"],[class~="bg-[#fafafd]"],[class~="bg-[#fafbfc]"],[class~="bg-[#f7f7fa]"],[class~="bg-[#f5f6f8]"],[class~="bg-[#f5f7fc]"],[class~="bg-[#f3f1f8]"],[class~="bg-[#f0ebff]"],[class~="bg-[#f2f0f8]"],[class~="bg-[#f1f1f5]"],[class~="bg-[#eef0f4]"],[class~="bg-[#edf0f5]"],[class~="bg-[#ece8fb]"],[class~="bg-[#eee9fb]"]) { background-color:#171717!important; color:#fff!important; border-color:#262626!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] :is([class~="bg-[#171c26]"],[class~="bg-[#10151e]"],[class~="bg-[#202631]"],[class~="bg-[#222934]"],[class~="bg-[#1c222d]"],[class~="bg-[#1a1f29]"],[class~="bg-[#191e28]"],[class~="bg-[#141923]"],[class~="bg-[#131923]"],[class~="bg-[#242936]"],[class~="bg-[#171923]"],[class~="bg-[#1a202b]"],[class~="bg-[#111620]"],[class~="bg-[#111827]"],[class~="bg-[#252333]"]) { background-color:#fff!important; color:#171717!important; border-color:#e5e5e5!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] :is([class~="text-[#e8ecf4]"],[class~="text-[#e7eaf2]"],[class~="text-[#f0f2f7]"],[class~="text-[#c5cbd7]"],[class~="text-[#c0c7d4]"],[class~="text-[#aab5c5]"],[class~="text-[#aab4c4]"],[class~="text-[#a8b3c4]"],[class~="text-[#c2c9d5]"],[class~="text-[#bac2d0]"],[class~="text-[#b6c0cf]"],[class~="text-[#c4cad7]"],[class~="text-[#b8c2d0]"],[class~="text-[#b8c3d3]"]) { color:#292929!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] :is([class~="text-[#9daabc]"],[class~="text-[#9ba8ba]"],[class~="text-[#aeb8c8]"],[class~="text-[#8f9bad]"],[class~="text-[#9eabbd]"],[class~="text-[#98a5b8]"],[class~="text-[#8794a8]"],[class~="text-[#8b98ab]"],[class~="text-[#8f9bae]"],[class~="text-[#93a0b3]"],[class~="text-[#a1adbf]"],[class~="text-[#a2adbf]"]) { color:#737373!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="dark"] :is([class~="text-[#292d38]"],[class~="text-[#303441]"],[class~="text-[#343845]"],[class~="text-[#252833]"],[class~="text-[#4b5060]"],[class~="text-[#555b69]"],[class~="text-[#626978]"],[class~="text-[#687080]"],[class~="text-[#727988]"],[class~="text-[#737988]"],[class~="text-[#747b88]"]) { color:#fff!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="dark"] :is([class~="border-[#343b48]"],[class~="border-[#303743]"],[class~="border-[#3a4250]"],[class~="border-[#424b5a]"],[class~="border-[#353d49]"],[class~="border-[#252c37]"],[class~="border-[#343b49]"]) { border-color:#262626!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] :is([class~="border-[#343b48]"],[class~="border-[#303743]"],[class~="border-[#3a4250]"],[class~="border-[#424b5a]"],[class~="border-[#353d49]"],[class~="border-[#252c37]"],[class~="border-[#343b49]"],[class~="border-[#342c48]"],[class~="border-[#51456f]"]) { border-color:#e5e5e5!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="dark"] main article:not(.reel-canvas-card),
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="dark"] main aside > section { background-color:#171717!important; border-color:#262626!important; color:#fff!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] main article:not(.reel-canvas-card),
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] main aside > section { background-color:#fff!important; border-color:#e5e5e5!important; color:#171717!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] input:not([type="range"]),
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] textarea,
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="light"] select { background-color:#fff!important; color:#171717!important; border-color:#e5e5e5!important; }
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="dark"] input:not([type="range"]),
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="dark"] textarea,
        .sociality-shell:not([data-page="Réels"])[data-visual-tone="dark"] select { background-color:#111!important; color:#fff!important; border-color:#262626!important; }
        .sociality-shell :is(header,main article,main section,aside,nav[aria-label="Navigation principale"],[role="dialog"],input,textarea,select) { transition:background-color .2s ease,border-color .2s ease,color .2s ease,box-shadow .2s ease; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-topbar,
        .sociality-shell[data-visual-tone="light"] .sociality-following-panel,
        .sociality-shell[data-visual-tone="light"] .sociality-premium-hero { color:#fff!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-topbar [class*="text-white"],
        .sociality-shell[data-visual-tone="light"] .sociality-following-panel [class*="text-white"] { color:#fff!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-composer textarea { background:transparent!important; }
        .sociality-shell[data-visual-tone="dark"] .sociality-algo-composer textarea { background:transparent!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-theme-menu { background:rgba(255,255,255,.9); }
        .sociality-shell[data-visual-tone="dark"] .sociality-theme-menu { background:rgba(17,17,17,.9); }
        /* V18: the page canvas itself follows the selected theme, including the custom wallpaper layer. */
        .sociality-shell { background-color:var(--ft-page,#080808)!important; transition:background-color .28s ease,color .28s ease; }
        .sociality-shell[data-visual-tone="dark"] { --ft-page:#080808; --ft-surface:#111111; --ft-card:#171717; --ft-border:#262626; --ft-text:#fff; --ft-muted:#a1a1aa; background-color:#080808!important; }
        .sociality-shell[data-visual-tone="light"] { --ft-page:#fafafa; --ft-surface:#fff; --ft-card:#fff; --ft-border:#e5e5e5; --ft-text:#171717; --ft-muted:#737373; background-color:#fafafa!important; }
        .sociality-shell[data-visual-tone="light"][data-wallpaper-style="minimal"] { background-image:radial-gradient(ellipse at 14% 5%,rgba(180,190,207,.17),transparent 34%),repeating-linear-gradient(135deg,rgba(60,68,82,.025) 0 1px,transparent 1px 32px),linear-gradient(180deg,#fafafa 0%,#f7f7f8 58%,#f0f0f1 100%)!important; }
        .sociality-shell[data-visual-tone="dark"][data-wallpaper-style="minimal"] { background-image:radial-gradient(ellipse at 14% 5%,rgba(167,139,250,.10),transparent 34%),repeating-linear-gradient(135deg,rgba(255,255,255,.018) 0 1px,transparent 1px 32px),linear-gradient(180deg,#080808 0%,#0b0b0c 58%,#101010 100%)!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-wallpaper-theme-wash { background:linear-gradient(180deg,rgba(250,250,250,.34),rgba(250,250,250,.54)); transition:background .28s ease; }
        .sociality-shell[data-visual-tone="dark"] .sociality-wallpaper-theme-wash { background:linear-gradient(180deg,rgba(8,8,8,.34),rgba(8,8,8,.58)); transition:background .28s ease; }
        .sociality-shell[data-visual-tone="light"] .sociality-wallpaper-layer { filter:saturate(.92) brightness(1.02); }
        .sociality-shell[data-visual-tone="dark"] .sociality-wallpaper-layer { filter:saturate(.92) brightness(.72); }
        .sociality-shell[data-visual-tone="dark"] .sociality-algo-float { background:radial-gradient(circle at 30% 18%,#554667,#24202f 58%,#111016)!important; color:#fff!important; border-color:color-mix(in srgb,var(--led-color) 44%,#fff 18%)!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-float { background:radial-gradient(circle at 30% 18%,#fff,#f2eaff 60%,#e6def7)!important; color:#382c4d!important; border-color:color-mix(in srgb,var(--led-color) 38%,#fff 62%)!important; box-shadow:0 12px 30px rgba(78,60,110,.18),0 0 0 5px rgba(120,95,170,.045)!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-float .algo-float-label { background:#fff!important; color:#3a2e4c!important; border-color:#ded4f0!important; }
        .sociality-shell[data-visual-tone="dark"] .sociality-algo-float .algo-float-label { background:#191620!important; color:#fff!important; border-color:rgba(255,255,255,.2)!important; }
        /* Dock alignment uses the actual viewport center, not its inner grid width. */
        .sociality-dock.sociality-dock-v17 { left:50%!important; right:auto!important; margin:0!important; width:min(510px,calc(100vw - 32px))!important; bottom:calc(12px + env(safe-area-inset-bottom,0px))!important; transform:translate3d(-50%,0,0)!important; }
        .sociality-dock-v17 .grid { width:100%; grid-template-columns:minmax(0,1fr) minmax(0,1fr) 66px minmax(0,1fr) minmax(0,1fr)!important; align-items:center; gap:3px!important; }
        .sociality-dock-v17 .sociality-create-button { margin-inline:auto!important; }
        .sociality-shell[data-visual-tone="dark"] header { background:rgba(8,8,8,.82)!important; color:#fff!important; border-color:#262626!important; box-shadow:0 8px 30px rgba(0,0,0,.28)!important; }
        .sociality-shell[data-visual-tone="light"] header { background:rgba(250,250,250,.84)!important; color:#171717!important; border-color:#e5e5e5!important; box-shadow:0 8px 30px rgba(0,0,0,.045)!important; }
        .sociality-shell[data-visual-tone="dark"] main > section:not(.sociality-following-panel):not(.sociality-premium-hero),
        .sociality-shell[data-visual-tone="dark"] main article:not(.reel-canvas-card),
        .sociality-shell[data-visual-tone="dark"] main aside > section { border-color:#262626!important; }
        .sociality-shell[data-visual-tone="dark"] main input:not([type="range"]),
        .sociality-shell[data-visual-tone="dark"] main textarea,
        .sociality-shell[data-visual-tone="dark"] main select,
        .sociality-shell[data-visual-tone="dark"] [role="dialog"] input:not([type="range"]),
        .sociality-shell[data-visual-tone="dark"] [role="dialog"] textarea,
        .sociality-shell[data-visual-tone="dark"] [role="dialog"] select { background:#111!important; color:#fff!important; border-color:#262626!important; }
        .sociality-shell[data-visual-tone="light"] main input:not([type="range"]),
        .sociality-shell[data-visual-tone="light"] main textarea,
        .sociality-shell[data-visual-tone="light"] main select,
        .sociality-shell[data-visual-tone="light"] [role="dialog"] input:not([type="range"]),
        .sociality-shell[data-visual-tone="light"] [role="dialog"] textarea,
        .sociality-shell[data-visual-tone="light"] [role="dialog"] select { background:#fff!important; color:#171717!important; border-color:#e5e5e5!important; }
        .sociality-shell[data-visual-tone="dark"] [role="dialog"] { border-color:#262626!important; }
        .sociality-shell[data-visual-tone="light"] [role="dialog"] { border-color:#e5e5e5!important; }
        .sociality-theme-menu { background:var(--ft-surface,#111); border-color:var(--ft-border,#262626); color:var(--ft-text,#fff); box-shadow:var(--ft-glass-shadow); backdrop-filter:blur(24px) saturate(150%); -webkit-backdrop-filter:blur(24px) saturate(150%); }
        .sociality-theme-choice { color:var(--ft-muted); }
        .sociality-theme-choice:hover { background:color-mix(in srgb,var(--ft-muted) 12%,transparent); color:var(--ft-text); }
        .sociality-theme-choice-active { background:color-mix(in srgb,var(--led-color,#a78bfa) 18%,var(--ft-surface)); color:var(--ft-text); box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--led-color,#a78bfa) 34%,transparent); }
        /* Floating glass dock: translucent enough to reveal media, dense enough to keep contrast. */
        .sociality-dock.sociality-dock-v17 {
          isolation:isolate; width:min(520px,calc(100% - 24px)); min-height:72px; padding:7px 12px calc(7px + env(safe-area-inset-bottom,0px));
          border:1px solid var(--ft-glass-edge)!important; background:var(--ft-glass)!important; color:var(--ft-text)!important;
          -webkit-backdrop-filter:blur(28px) saturate(165%); backdrop-filter:blur(28px) saturate(165%);
          box-shadow:var(--ft-glass-shadow),inset 0 1px 0 rgba(255,255,255,.10)!important;
          transform:translateX(-50%); transition:background .22s ease,border-color .22s ease,box-shadow .22s ease;
        }
        .sociality-dock.sociality-dock-v17::before { content:""; position:absolute; inset:1px; z-index:-1; border-radius:inherit; pointer-events:none; border:1px solid rgba(255,255,255,.055); }
        .sociality-dock-v17 button:not(.sociality-create-button) { min-height:52px; position:relative; color:var(--ft-muted)!important; border-radius:17px; transition:color .18s ease,background .18s ease,transform .18s ease; }
        .sociality-dock-v17 button:not(.sociality-create-button):hover { background:color-mix(in srgb,var(--ft-muted) 12%,transparent)!important; color:var(--ft-text)!important; }
        .sociality-dock-v17 button[aria-current="page"] { background:color-mix(in srgb,var(--ft-text) 8%,transparent)!important; color:var(--ft-text)!important; }
        .sociality-dock-v17 button[aria-current="page"]::after { content:""; position:absolute; bottom:3px; left:50%; width:14px; height:2px; border-radius:99px; background:var(--led-color,#a78bfa); transform:translateX(-50%); box-shadow:0 0 10px color-mix(in srgb,var(--led-color,#a78bfa) 70%,transparent); }
        .sociality-dock-v17 .sociality-create-button { width:62px!important; height:62px!important; border-color:rgba(255,255,255,.65)!important; box-shadow:0 8px 24px rgba(0,0,0,.34),inset 0 1px 0 rgba(255,255,255,.38)!important; }
        .sociality-shell[data-page="Réels"] .sociality-dock-v17 { display:none!important; }
        /* ALGO remains the existing local assistant. These styles only refine its presentation. */
        .sociality-algo-panel { border-color:var(--ft-border,#262626)!important; background:var(--ft-surface,#111)!important; color:var(--ft-text,#fff); box-shadow:0 28px 90px rgba(0,0,0,.32),0 0 0 1px color-mix(in srgb,var(--led-color,#a78bfa) 9%,transparent)!important; }
        .sociality-algo-panel .sociality-algo-topbar { box-shadow:inset 0 -1px 0 rgba(255,255,255,.1); }
        .sociality-algo-body { background:var(--ft-page,#080808)!important; }
        .sociality-algo-history { color:var(--ft-text,#fff); }
        .sociality-algo-insights { background:var(--ft-card,#171717)!important; border-color:var(--ft-border,#262626)!important; }
        .sociality-algo-composer { background:var(--ft-surface,#111)!important; border-color:var(--ft-border,#262626)!important; }
        .sociality-algo-composer form { background:var(--ft-card,#171717)!important; border-color:var(--ft-border,#262626)!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-panel { color:#171717; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-body { background:#fafafa!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-insights { background:#fff!important; border-color:#e5e5e5!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-history > div > div:not([class*="bg-[#a78bfa]"]) { border-color:#e5e5e5!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-history > div > div[class*="bg-[#171c26]"] { background:#fff!important; color:#171717!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-history [class*="text-[#c5cbd7]"],
        .sociality-shell[data-visual-tone="light"] .sociality-algo-history [class*="text-[#d4cdea]"],
        .sociality-shell[data-visual-tone="light"] .sociality-algo-history [class*="text-[#b8accf]"],
        .sociality-shell[data-visual-tone="light"] .sociality-algo-history [class*="text-[#c3cada]"] { color:#292929!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-composer { background:#fff!important; border-color:#e5e5e5!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-composer form { background:#fafafa!important; border-color:#e5e5e5!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-algo-composer textarea { color:#171717!important; }
        /* ALGO kawaii mini-face: the same assistant identity with a softer expression. */
        .algo-face { --algo-face-color:var(--led-color,#a78bfa); position:relative; display:inline-flex; flex:0 0 auto; align-items:center; justify-content:center; border:1px solid color-mix(in srgb,var(--algo-face-color) 48%,white 22%); border-radius:47% 47% 44% 44% / 45% 45% 49% 49%; overflow:hidden; background:linear-gradient(155deg,#fffaff 0%,#f4eaff 48%,#e8ddfb 100%); box-shadow:inset 0 1px 2px rgba(255,255,255,.98),inset 0 -4px 9px rgba(95,75,130,.12),0 0 0 1px rgba(255,255,255,.4),0 0 16px color-mix(in srgb,var(--algo-face-color) 31%,transparent); isolation:isolate; }
        .algo-face[data-tone="dark"] { background:linear-gradient(155deg,#494055 0%,#272132 54%,#191620 100%); border-color:color-mix(in srgb,var(--algo-face-color) 50%,white 10%); box-shadow:inset 0 1px 2px rgba(255,255,255,.20),inset 0 -3px 8px rgba(0,0,0,.34),0 0 0 1px rgba(255,255,255,.08),0 0 15px color-mix(in srgb,var(--algo-face-color) 24%,transparent); }
        .algo-face-shine { position:absolute; inset:2px 4px auto; height:35%; border-radius:50%; background:linear-gradient(180deg,rgba(255,255,255,.65),transparent); opacity:.68; pointer-events:none; }
        .algo-face[data-tone="dark"] .algo-face-shine { opacity:.24; }
        .algo-face-eyes { position:absolute; left:0; right:0; top:31%; display:flex; align-items:center; justify-content:center; gap:22%; transition:transform .22s ease; }
        .algo-face-eye { position:relative; display:block; width:19%; height:29%; min-height:5px; border-radius:50% 50% 46% 46%; background:#31243d; box-shadow:0 1px 0 rgba(255,255,255,.18),0 0 4px color-mix(in srgb,var(--algo-face-color) 34%,transparent); transform-origin:center; animation:algoKawaiiBlink 5.8s ease-in-out infinite; }
        .algo-face-eye b { position:absolute; top:16%; left:24%; width:27%; height:24%; border-radius:50%; background:#fff; box-shadow:0 0 2px rgba(255,255,255,.7); }
        .algo-face-cheeks { position:absolute; left:0; right:0; top:62%; display:flex; justify-content:space-around; padding:0 8%; pointer-events:none; }
        .algo-face-cheeks i { display:block; width:13%; aspect-ratio:1.4/1; border-radius:50%; background:color-mix(in srgb,#ff9bb8 70%,var(--algo-face-color) 30%); filter:blur(.15px); opacity:.7; }
        .algo-face-mouth { position:absolute; left:50%; top:66%; width:22%; height:12%; border-bottom:1.7px solid #8c587f; border-radius:0 0 90% 90%; transform:translateX(-50%); transition:all .22s ease; }
        .algo-face[data-tone="dark"] .algo-face-mouth { border-color:#ffd5e8; }
        .algo-face-sparkle { position:absolute; right:9%; top:10%; font-size:8px; line-height:1; color:var(--algo-face-color); text-shadow:0 0 7px color-mix(in srgb,var(--algo-face-color) 85%,transparent); opacity:.82; animation:algoSparkle 3.8s ease-in-out infinite; }
        .algo-face--happy .algo-face-mouth,.algo-face--satisfied .algo-face-mouth,.algo-face--morning .algo-face-mouth { width:29%; height:17%; border-bottom-width:2px; }
        .algo-face--happy .algo-face-cheeks i,.algo-face--satisfied .algo-face-cheeks i,.algo-face--morning .algo-face-cheeks i { opacity:.95; transform:scale(1.18); }
        .algo-face--thinking .algo-face-eyes { transform:translate(-2px,-3px) rotate(-8deg); }
        .algo-face--writing .algo-face-eyes { transform:translateY(3px) scale(.94); }
        .algo-face--speaking .algo-face-mouth { width:14%; height:17%; border:1.8px solid #8c587f; border-radius:50%; background:color-mix(in srgb,var(--algo-face-color) 22%,transparent); }
        .algo-face--confused .algo-face-mouth { width:17%; height:4%; border-radius:9px; border-bottom-style:dashed; transform:translateX(-50%) rotate(-12deg); }
        .algo-face--sleep .algo-face-eye,.algo-face--evening .algo-face-eye { height:2px; min-height:2px; border-radius:8px; animation:none; }
        .algo-face--sleep .algo-face-mouth { width:12%; height:7%; opacity:.65; }
        .algo-face--neutral .algo-face-mouth { width:16%; height:0; border-radius:0; border-bottom:1.5px solid #8c587f; }
        .algo-face--neutral .algo-face-cheeks i { opacity:.36; }
        @keyframes algoKawaiiBlink { 0%,43%,47%,100% { transform:scaleY(1); } 45% { transform:scaleY(.10); } }
        @keyframes algoSparkle { 0%,100% { opacity:.48; transform:scale(.82) rotate(0); } 50% { opacity:1; transform:scale(1.12) rotate(12deg); } }
        .algo-face[data-motion="reduced"] .algo-face-eye { animation-duration:9s; }
        .algo-face[data-motion="off"] .algo-face-eye,.algo-face[data-motion="off"] .algo-face-mouth,.algo-face[data-motion="off"] .algo-face-sparkle { animation:none!important; transition:none!important; }
        .sociality-algo-panel[data-face-motion="reduced"] .algo-face-eye { animation-duration:9s; }
        .sociality-algo-panel[data-face-motion="off"] .algo-face-eye,.sociality-algo-panel[data-face-motion="off"] .algo-face-mouth,.sociality-algo-panel[data-face-motion="off"] .algo-face-sparkle { animation:none!important; transition:none!important; }
        .sociality-algo-panel[data-face-enabled="false"] .algo-face-eye { animation:none!important; }
        @media (max-width:640px) {
          .sociality-dock.sociality-dock-v17 { left:50%!important; right:auto!important; width:min(510px,calc(100vw - 24px))!important; min-height:68px; padding:5px 8px; bottom:calc(10px + env(safe-area-inset-bottom,0px))!important; transform:translate3d(-50%,0,0)!important; }
          .sociality-dock-v17 .grid { grid-template-columns:minmax(0,1fr) minmax(0,1fr) 60px minmax(0,1fr) minmax(0,1fr)!important; gap:2px!important; }
          .sociality-dock-v17 button:not(.sociality-create-button) { min-height:48px; padding-left:2px!important; padding-right:2px!important; }
          .sociality-dock-v17 button:not(.sociality-create-button) span:last-child { font-size:8px!important; }
          .sociality-dock-v17 .sociality-create-button { width:58px!important; height:58px!important; }
          .sociality-algo-panel { right:10px!important; width:min(440px,calc(100vw - 20px))!important; bottom:calc(84px + env(safe-area-inset-bottom,0px))!important; }
        }
        @media (prefers-reduced-motion:reduce) {
          .sociality-shell,.sociality-shell * { scroll-behavior:auto!important; animation-duration:.01ms!important; transition-duration:.01ms!important; }
          .algo-face-eye { animation:none!important; }
        }
      `}</style>
      <header className="sociality-global-header sticky top-0 z-40">
        <div className="sociality-global-header-inner mx-auto flex max-w-[1520px] items-center justify-between gap-3 px-3 sm:px-5 lg:px-7">
          <div className="sociality-header-brand-group">
            <button
              type="button"
              onClick={() => { setProfileMenuOpen(false); setNotificationsOpen(false); setUniverseMenuOpen((value) => !value); }}
              className="sociality-header-menu-trigger"
              aria-label="Ouvrir le menu principal"
              aria-expanded={universeMenuOpen}
              title="Menu principal"
            >
              <Icon name="grid" size={18} />
            </button>
            <button type="button" onClick={() => goTo("Accueil")} className="sociality-header-brand-link" aria-label="SOCIALITY · Accueil" title="Accueil">
              <BrandMark />
            </button>
          </div>

          <nav className="sociality-header-primary-nav" aria-label="Navigation principale">
            {[
              { label: "Découvrir", target: "Découvrir", icon: "explore" },
            ].map((item) => (
              <button
                key={item.target}
                type="button"
                onClick={() => goTo(item.target)}
                aria-current={page === item.target ? "page" : undefined}
                className={`sociality-header-nav-item ${page === item.target ? "is-active" : ""}`}
              >
                <Icon name={item.icon} size={16} />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="sociality-header-search">
            <Icon name="search" size={17} />
            <input
              ref={headerSearchRef}
              value={search}
              onFocus={() => setSearchFocused(true)}
              onChange={(event) => { setSearch(event.target.value); if (!["Accueil", "Enregistrés", "Profil"].includes(page)) setPage("Accueil"); }}
              placeholder="Rechercher sur SOCIALITY"
              aria-label="Rechercher des personnes, publications et sujets"
            />
            {search.trim() ? (
              <button type="button" onClick={() => { setSearch(""); setSearchFocused(false); headerSearchRef.current?.blur(); }} aria-label="Effacer la recherche" className="sociality-header-search-clear">
                <Icon name="close" size={14} />
              </button>
            ) : <kbd>Ctrl K</kbd>}
          </div>

          <div className="sociality-header-actions">
            <button type="button" onClick={openCreateHub} className="sociality-header-create" aria-label="Créer du contenu" title="Créer du contenu">
              <Icon name="plus" size={18} />
              <span>Créer</span>
            </button>
            <button
              type="button"
              onClick={() => { setProfileMenuOpen(false); setNotificationsOpen(false); goTo("Messages"); }}
              className={`sociality-header-icon ${page === "Messages" ? "is-active" : ""}`}
              aria-label="Messages"
              title="Messages"
            >
              <Icon name="message" size={19} />
              {totalUnread > 0 && <span className="sociality-header-badge">{totalUnread > 99 ? "99+" : totalUnread}</span>}
            </button>
            <div className="sociality-header-notification-wrap">
              <button
                type="button"
                onClick={() => { setProfileMenuOpen(false); setUniverseMenuOpen(false); setNotificationsOpen((value) => !value); }}
                className={`sociality-header-icon ${notificationsOpen ? "is-active" : ""}`}
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                title="Notifications"
              >
                <Icon name="bell" size={19} />
              </button>
              {notificationsOpen && <div className="sociality-header-notification-popover">
                <div className="sociality-header-popover-heading"><div><strong>Notifications</strong><small>Ton activité sur SOCIALITY</small></div><span className="sociality-header-popover-indicator" /></div>
                <div className="sociality-header-empty-state"><span><Icon name="bell" size={18} /></span><b>Aucune notification pour le moment</b><p>Les nouvelles interactions apparaîtront ici.</p></div>
                <button type="button" onClick={() => { setNotificationsOpen(false); goTo("Paramètres"); }} className="sociality-header-popover-action">Gérer les notifications <Icon name="arrow" size={14} /></button>
              </div>}
            </div>
            <button
              type="button"
              onClick={() => { setUniverseMenuOpen(false); setNotificationsOpen(false); setProfileMenuOpen((value) => !value); }}
              className={`sociality-header-account-trigger ${profileMenuOpen ? "is-active" : ""}`}
              aria-label="Ouvrir le menu de ton compte"
              aria-expanded={profileMenuOpen}
              title="Mon compte"
            >
              <Avatar person={profile} size="h-8 w-8" />
              <Icon name="chevronDown" size={13} />
            </button>
          </div>
        </div>
      </header>

      {profileMenuOpen && <>
        <button type="button" className="sociality-header-menu-backdrop" aria-label="Fermer le menu du compte" onClick={() => setProfileMenuOpen(false)} />
        <section className="sociality-header-account-menu" aria-label="Menu de ton compte">
          <div className="sociality-header-account-summary">
            <Avatar person={profile} size="h-11 w-11" />
            <div className="min-w-0"><strong>{profile.name || "Mon compte"}</strong><span>{profile.handle ? (String(profile.handle).startsWith("@") ? profile.handle : `@${profile.handle}`) : (serverAuthStatus === "authenticated" ? "Compte SOCIALITY" : "Session non connectée")}</span></div>
          </div>
          <div className="sociality-header-account-links">
            {[
              { label: "Mon profil", detail: "Voir et modifier ton profil", icon: "user", target: "Profil" },
              { label: "Ton Centre", detail: "Vue d’ensemble de ton compte", icon: "grid", target: "Centre" },
              { label: "F&T ID", detail: "Identité et sécurité", icon: "shield", target: "F&T ID" },
              { label: "Personnalisation", detail: "Apparence et préférences", icon: "sliders", target: "Personnalisation" },
              { label: "Paramètres", detail: "Confidentialité et réglages", icon: "settings", target: "Paramètres" },
              { label: "Sociality Premium", detail: "Avantages et abonnement", icon: "crown", target: "Sociality Premium" },
            ].map((item) => (
              <button key={item.target} type="button" onClick={() => goTo(item.target)} className="sociality-header-account-link">
                <span className="sociality-header-account-link-icon"><Icon name={item.icon} size={16} /></span>
                <span className="sociality-header-account-link-copy"><b>{item.label}</b><small>{item.detail}</small></span>
                <Icon name="arrow" size={13} className="sociality-header-account-link-arrow" />
              </button>
            ))}
          </div>
          <div className="sociality-header-account-footer">
            {serverAuthStatus === "authenticated" ? (
              <button type="button" onClick={() => { setProfileMenuOpen(false); if (window.confirm("Te déconnecter de SOCIALITY ?")) void logoutSociality(); }}><Icon name="logout" size={15} /> Se déconnecter</button>
            ) : <a href="/connexion"><Icon name="user" size={15} /> Se connecter</a>}
          </div>
        </section>
      </>}

      {searchFocused && search.trim().length >= 2 && page !== "Réels" && <>
        <button className="fixed inset-0 z-[48] cursor-default bg-transparent" aria-label="Fermer les résultats de recherche" onClick={() => setSearchFocused(false)} />
        <section className="sociality-search-results fixed left-1/2 top-[74px] z-[49] w-[min(520px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-[22px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] text-[var(--adaptive-ink)] shadow-[0_22px_70px_rgba(0,0,0,.28)]" aria-label="Résultats de recherche">
          <div className="flex items-center justify-between border-b border-[var(--adaptive-border)] px-4 py-3"><span className="text-[10px] font-black uppercase tracking-[.14em]">Membres SOCIALITY</span><span className="text-[10px] text-[var(--adaptive-muted)]">{searchLoading ? "Recherche…" : `${searchUsers.length} résultat(s)`}</span></div>
          <div className="max-h-[min(55dvh,420px)] overflow-y-auto p-2">
            {searchLoading && <p className="px-3 py-4 text-center text-xs text-[var(--adaptive-muted)]">Recherche des comptes…</p>}
            {!searchLoading && searchUsers.map((person) => <button key={person.id} onMouseDown={(event) => event.preventDefault()} onClick={() => openAccount(person)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-[var(--adaptive-raised)]"><Avatar person={person} size="h-10 w-10"/><span className="min-w-0 flex-1"><b className="block truncate text-xs">{person.name}</b><small className="mt-0.5 block truncate text-[10px] text-[var(--adaptive-muted)]">{person.handle}</small></span><Icon name="arrow" size={16} className="text-[var(--adaptive-muted)]"/></button>)}
            {!searchLoading && searchUsers.length === 0 && <p className="px-3 py-5 text-center text-xs text-[var(--adaptive-muted)]" role={searchError ? "alert" : undefined}>{searchError ? `Recherche indisponible : ${searchError}` : `Aucun membre trouvé pour « ${search.trim()} ».`}</p>}
          </div>
          <div className="border-t border-[var(--adaptive-border)] px-4 py-2"><button onClick={() => { setSearchFocused(false); setPage("Accueil"); }} className="text-[10px] font-bold text-[var(--adaptive-muted)]">Voir les publications correspondant au texte dans le fil</button></div>
        </section>
      </>}

      {universeMenuOpen && <>
        <button aria-label="Fermer le menu SOCIALITY" onClick={() => setUniverseMenuOpen(false)} className="fixed inset-0 z-[54] cursor-default bg-black/40 backdrop-blur-[3px]" />
        <section role="dialog" aria-modal="true" aria-label="Menu principal SOCIALITY" className="fixed left-3 top-[76px] z-[55] flex max-h-[min(78dvh,720px)] w-[min(560px,calc(100vw-24px))] flex-col overflow-hidden rounded-[26px] border border-white/15 bg-[#10141d]/[.97] p-4 text-white shadow-[0_28px_100px_rgba(0,0,0,.64)] backdrop-blur-3xl sm:left-5 sm:top-[82px] sm:p-5">
          <div className="flex shrink-0 items-start gap-3 border-b border-white/10 pb-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] border border-white/10 bg-white/[.06]"><img src="/sociality-mark.png" alt="SOCIALITY" className="h-7 w-7 object-contain" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-[9px] font-black uppercase tracking-[.24em] text-[#a99bd1]">MENU PRINCIPAL</p>
              <h2 className="mt-1 text-lg font-black tracking-[-.03em] sm:text-xl">Ton espace SOCIALITY</h2>
              <p className="mt-1 text-[10px] leading-4 text-white/50 sm:text-xs">Retrouve tes espaces et tes outils au même endroit.</p>
            </div>
            <button onClick={() => setUniverseMenuOpen(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[.05] text-white/65 transition hover:bg-white/10 hover:text-white" aria-label="Fermer"><Icon name="close" size={17}/></button>
          </div>
          <div className="mt-3 flex shrink-0 flex-wrap gap-2">
            {[{label:"Accueil",icon:"home",target:"Accueil"},{label:"Découvrir",icon:"explore",target:"Découvrir"},{label:"Créer",icon:"plus",action:"create"},{label:"Premium",icon:"crown",target:"Sociality Premium"}].map((item) => <button key={item.label} onClick={() => item.action === "create" ? (setUniverseMenuOpen(false), openCreateHub()) : goTo(item.target)} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.045] px-3 py-2 text-[10px] font-extrabold text-white/75 transition hover:border-[#8873bb]/60 hover:bg-[#8873bb]/15 hover:text-white"><Icon name={item.icon} size={14}/>{item.label}</button>)}
          </div>
          <div className="mt-3 grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-2">
            {[
              {title:"Explorer",hint:"Le fil et la communauté",items:[{label:"Accueil",detail:"Ton fil personnalisé",icon:"home",target:"Accueil"},{label:"Découvrir",detail:"Tendances et créateurs",icon:"explore",target:"Découvrir"},{label:"Réels",detail:"Vidéos courtes",icon:"play",target:"Réels"},{label:"Messages",detail:"Tes conversations",icon:"message",target:"Messages"},{label:"Communautés",detail:"Tes groupes",icon:"users",target:"Communautés"},{label:"Événements",detail:"Rendez-vous et activités",icon:"calendar",target:"Événements"}]},
              {title:"Créer",hint:"Tes outils de création",items:[{label:"Creator Space",detail:"Ton espace créateur",icon:"spark",target:"Creator Space"},{label:"Studio vidéo",detail:"Monter et publier",icon:"videoCamera",target:"Studio vidéo"},{label:"Brouillons",detail:"Reprendre un projet",icon:"edit",target:"Brouillons"},{label:"Collections",detail:"Tes collections",icon:"layers",target:"Collections"}]},
              {title:"Mon espace",hint:"Tes contenus et ton identité",items:[{label:"Mes favoris",detail:"Publications enregistrées",icon:"bookmark",target:"Enregistrés"},{label:"Souvenirs",detail:"Stories et archives",icon:"image",target:"Souvenirs"},{label:"Historique",detail:"Ton activité récente",icon:"clock",target:"Historique"},{label:"Identité",detail:"Ton profil SOCIALITY",icon:"user",target:"Identité"},{label:"F&T ID",detail:"Identité connectée F&T",icon:"user",target:"F&T ID"}]},
              {title:"Contrôle",hint:"Réglages et assistance",items:[{label:"Ton Centre",detail:"Vue d'ensemble du compte",icon:"grid",target:"Centre"},{label:"ALGO",detail:"Préférences et recommandations",icon:"spark",target:"ALGO Control"},{label:"Personnalisation",detail:"Fonds et apparence",icon:"sliders",target:"Personnalisation"},{label:"Paramètres",detail:"Préférences du compte",icon:"settings",target:"Paramètres"},{label:"Sécurité",detail:"Confidentialité et accès",icon:"shield",target:"Sécurité"},{label:"Bêta & retours",detail:"Signaler un bug et suivre la bêta",icon:"message",target:"Bêta & retours"},{label:"Sociality Premium",detail:"Fonctions et avantages",icon:"crown",target:"Sociality Premium"},...(adminEnabled ? [{label:"Administration",detail:"Outils d'administration",icon:"shield",target:"Administration"}] : [])]}
            ].map((group) => <section key={group.title} className="rounded-[19px] border border-white/[.09] bg-white/[.025] p-3 sm:p-3.5"><div className="mb-2 px-1"><h3 className="text-[10px] font-black uppercase tracking-[.16em] text-white/85">{group.title}</h3><p className="mt-1 text-[9px] text-white/35">{group.hint}</p></div><div className="space-y-0.5">{group.items.map((item) => <button key={item.target} onClick={() => goTo(item.target)} className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-white/[.07]"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/[.08] bg-white/[.035] text-white/55 transition group-hover:border-white/20 group-hover:text-white"><Icon name={item.icon} size={14}/></span><span className="min-w-0 flex-1"><b className="block truncate text-[10px] font-bold text-white/85">{item.label}</b><small className="mt-0.5 block truncate text-[8px] text-white/35">{item.detail}</small></span><Icon name="arrow" size={11} className="shrink-0 text-white/25 transition group-hover:translate-x-0.5 group-hover:text-white/75"/></button>)}</div></section>)}
          </div>
          <div className="mt-3 flex shrink-0 items-center justify-between gap-2 border-t border-white/10 pt-3"><span className="text-[9px] text-white/35">SOCIALITY · Un univers, tous tes espaces.</span><button onClick={() => goTo("Sociality Premium")} className="rounded-full border border-white/15 bg-white/[.06] px-3 py-2 text-[9px] font-extrabold text-white/75 transition hover:bg-white/[.12]">Explorer Premium <Icon name="arrow" size={10} className="ml-1 inline"/></button></div>
        </section>
      </>}
      {wellbeingSettings.focusMode && page !== "Réels" && <div className="fixed right-3 top-[76px] z-50 flex items-center gap-2 rounded-full border border-[#8270bd] bg-[#211b31]/95 px-3 py-2 text-[9px] font-bold text-white shadow-lg"><span className="h-2 w-2 rounded-full bg-[#a78bfa]"/>Mode concentration<button onClick={()=>setWellbeingSettings(v=>({...v,focusMode:false}))} className="ml-1 text-[#d8caff]">Quitter</button></div>}
      <div className={page === "Réels" ? "reels-page-layout fixed inset-0 z-30 h-[100dvh] w-full overflow-hidden bg-[#05060a]" : `sociality-content-layout relative z-10 mx-auto grid max-w-[980px] grid-cols-1 gap-6 px-3 pt-5 sm:px-6 lg:gap-7 lg:px-8 lg:pt-7 ${page === "Messages" ? "lg:max-w-[1120px] lg:grid-cols-1 lg:justify-center" : "lg:max-w-[860px] lg:grid-cols-1 lg:justify-center"}`}>
        {serverAuthStatus === "guest" && <div className="mx-auto mt-3 w-[min(980px,calc(100%-24px))] rounded-2xl border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)]/90 px-4 py-3 text-xs text-[var(--adaptive-ink)]">Mode invité · <a href="/connexion" className="font-bold underline">Se connecter</a></div>}
        {serverAuthStatus === "unavailable" && <div role="status" className="mx-auto mt-3 w-[min(980px,calc(100%-24px))] rounded-2xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-xs text-amber-950">La vérification de session est temporairement indisponible. Les fonctions privées restent verrouillées.</div>}
      <main className={`sociality-main-content ${page === "Réels" ? "h-full min-w-0 w-full" : "min-w-0"}`}>
          {page !== "Réels" && <div className="sociality-mobile-search mb-4 md:hidden"><div className="flex h-11 items-center gap-3 rounded-2xl border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] px-4 text-[var(--adaptive-ink)]"><Icon name="search" size={18} className="text-[var(--adaptive-muted)]"/><input value={search} onFocus={() => setSearchFocused(true)} onChange={(event) => { setSearch(event.target.value); setPage("Accueil"); }} placeholder="Rechercher des membres..." className="w-full bg-transparent text-sm outline-none"/>{search.trim() && <button type="button" onClick={() => { setSearch(""); setSearchFocused(false); }} aria-label="Effacer la recherche" className="rounded-full p-1 text-[var(--adaptive-muted)]"><Icon name="close" size={15}/></button>}<button type="button" onClick={() => goTo("Découvrir")} aria-label="Ouvrir Discover" title="Découvrir" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--adaptive-border)] text-[var(--adaptive-muted)]"><Icon name="explore" size={17}/></button></div></div>}

          {page === "Accueil" && <>
            <section className="sociality-story-rail" aria-label="Stories de la communauté">
              <div className="sociality-story-list">
                <div className="sociality-story-entry sociality-story-entry-own">
                  <button type="button" className="sociality-story-open" onClick={() => ownStoryGroup ? openStoryGroup(ownStoryGroup) : openStoryComposer()} aria-label={ownStoryGroup ? "Voir ta story" : "Ajouter ta story"}>
                    <span className={`sociality-story-ring ${ownStoryGroup ? (ownStoryGroup.allSeen ? "is-seen" : "is-new") : "is-own"}`}>
                      <Avatar person={profile} size="h-[58px] w-[58px]" />
                    </span>
                    <span className="sociality-story-label">Ta story</span>
                  </button>
                  <button type="button" className="sociality-story-add" onClick={openStoryComposer} aria-label="Ajouter une story" title="Ajouter une story"><Icon name="plus" size={15}/></button>
                </div>
                {otherStoryGroups.map((group) => <button key={group.key} type="button" className="sociality-story-entry sociality-story-open" onClick={() => openStoryGroup(group)} aria-label={`Voir la story de ${group.latest?.name || "ce membre"}`}>
                  <span className={`sociality-story-ring ${group.allSeen ? "is-seen" : "is-new"}`}>
                    <Avatar person={group.latest} size="h-[58px] w-[58px]" />
                  </span>
                  <span className="sociality-story-label">{group.latest?.nickname || group.latest?.name || group.latest?.handle || "Membre"}</span>
                </button>)}
              </div>
              {otherStoryGroups.length === 0 && !ownStoryGroup && <p className="sociality-story-empty">Les stories des personnes que tu suis apparaîtront ici.</p>}
            </section>
            <div className="sociality-feed-controls mb-3 flex items-center justify-between gap-3">
              <div className="sociality-feed-tabs flex min-w-0 gap-1 rounded-full border border-[#343b48] bg-[#171c26] p-1" role="tablist" aria-label="Flux principal">
                {["Pour toi", "Abonnements", "Amis"].map((mode) => {
                  const selectedMode = feedMode === mode || (mode === "Pour toi" && !["Abonnements", "Amis"].includes(feedMode));
                  return <button key={mode} role="tab" aria-selected={selectedMode} onClick={() => { setFeedMode(mode); setFeedTab(mode === "Abonnements" ? "Abonnements" : "Pour toi"); setAlgoChronological(false); }} className={`sociality-feed-tab shrink-0 rounded-full px-3.5 py-2.5 text-[10px] font-extrabold transition sm:px-5 ${selectedMode ? "bg-[#a78bfa] text-white shadow-[0_5px_16px_rgba(167,139,250,.24)]" : "text-[#aab5c5] hover:bg-white/[.06] hover:text-white"}`}>{mode}</button>;
                })}
              </div>
              <div className="sociality-feed-actions flex shrink-0 items-center gap-2">
                <button type="button" onClick={() => void refreshServerFeed()} disabled={serverRefreshing} className="sociality-feed-action rounded-full border border-[#353c49] bg-[#171c26] px-3 py-2 text-[9px] font-extrabold text-[#c5cbd7] hover:border-[#8274b0] disabled:cursor-wait disabled:opacity-60">{serverRefreshing ? "Actualisation…" : "Actualiser"}</button>
                <button onClick={() => goTo("Découvrir")} className="sociality-feed-action rounded-full border border-[#353c49] bg-[#171c26] px-3 py-2 text-[9px] font-extrabold text-[#c5cbd7] hover:border-[#8274b0]">Découvrir</button>
                <button onClick={() => goTo("ALGO Control")} className="sociality-feed-action hidden rounded-full border border-[#4b4268] px-3 py-2 text-[9px] font-extrabold text-[#cbbaff] sm:inline-flex">ALGO</button>
              </div>
            </div>
            {feedMode === "Abonnements" && <section className="sociality-following-panel mb-5 overflow-hidden rounded-[26px] border border-[#35424b] bg-[#25323b] p-4 text-white shadow-[0_18px_42px_rgba(22,31,39,.18)] sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-white/55">TON CERCLE</p><h2 className="mt-1 text-xl font-black text-white">Following</h2><p className="mt-1 text-[11px] text-white/55">Les publications des comptes que tu suis.</p></div><div className="flex -space-x-2">{followingContacts.slice(0, 3).map((person)=><span key={person.id} className="rounded-full border-2 border-[#25323b]"><Avatar person={person} size="h-8 w-8"/></span>)}</div></div>
              <div className="mb-4 flex gap-2 overflow-x-auto pb-1">{["Tout", "Art", "Shorts", "Lifestyle", "Gaming"].map((item)=> <button key={item} onClick={()=>setCategory(item === "Art" ? "Créativité" : item === "Shorts" ? "Tout" : item)} className={`shrink-0 rounded-full px-3.5 py-2 text-[10px] font-bold transition ${((item === "Art" && category === "Créativité") || (item === "Shorts" && category === "Tout") || category === item) ? "bg-white text-[#26323b]" : "border border-white/10 bg-white/5 text-white/65 hover:bg-white/10"}`}>{item}</button>)}</div>
              <div className="grid grid-cols-2 gap-3">{visiblePosts.slice(0,4).map((post,index)=><button key={`following-${post.id}`} onClick={()=>{ if(post.mediaType === "video"){setActiveReel({id:`following-${post.id}`,author:post.author,title:post.text || "Réel",views:formatCount(post.likes || 0),image:post.image,mediaType:"video",category:post.category});setModal("reel");} else {setSearch(post.author?.name || "");notify(`Contenu de ${post.author?.name || "ton abonnement"}`);} }} className="group relative aspect-[1.12/1] overflow-hidden rounded-[18px] bg-[#34434d] text-left">{post.image ? (post.mediaType === "video" ? <video src={post.image} muted playsInline preload="metadata" className="h-full w-full object-cover transition duration-500 group-hover:scale-105"/> : <img src={post.image} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105"/>) : <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#556b79] to-[#303c47] p-4 text-center text-sm font-bold text-white">{post.text}</div>}<span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent"/><span className="absolute right-2 top-2 rounded-full bg-black/30 px-2 py-1 text-[8px] font-bold text-white/90 backdrop-blur">{wellbeingSettings.hideLikeCounts ? "Likes masqués" : index === 0 ? "Nouveau" : formatCount(post.likes || 0)}</span><span className="absolute bottom-3 left-3 right-3"><b className="block truncate text-[11px] text-white">{post.author?.name || "Membre"}</b><span className="mt-0.5 block truncate text-[9px] text-white/70">{post.category || "Social"} · {post.time || "Récemment"}</span></span></button>)}</div>
              {visiblePosts.length === 0 && <p className="rounded-2xl border border-white/10 bg-white/5 p-5 text-center text-xs text-white/70">Suis quelques comptes pour retrouver leurs contenus ici.</p>}
            </section>}
          </>}

          {page === "Découvrir" && <section className="space-y-6 text-[var(--adaptive-ink)]">
            <SectionTitle eyebrow="DISCOVER · SOCIALITY" title="Découvrir" subtitle="Explore les publications publiques, les créateurs et les sujets réellement partagés sur SOCIALITY." action={<div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] px-3 py-2 text-[9px] font-bold text-[var(--adaptive-muted)]">Données publiques</span>{serverAuthStatus==="authenticated"&&<button onClick={()=>void resetDiscoverHidden()} className="rounded-full border border-[var(--adaptive-border)] px-3 py-2 text-[9px] font-bold text-[var(--adaptive-muted)]">Réinitialiser les masquages</button>}</div>} />
            <div className="rounded-[24px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-3 shadow-[0_10px_36px_rgba(0,0,0,.06)] sm:p-4">
              <label className="flex h-12 items-center gap-3 rounded-2xl border border-[var(--adaptive-border)] bg-[var(--adaptive-raised)] px-4">
                <Icon name="search" size={18} className="text-[var(--adaptive-muted)]" />
                <input value={discoverQuery} onChange={(event) => setDiscoverQuery(event.target.value)} placeholder="Rechercher un sujet, un hashtag ou un créateur…" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--adaptive-muted)]" />
                {discoverQuery && <button onClick={() => setDiscoverQuery("")} className="rounded-full p-1 text-[var(--adaptive-muted)]" aria-label="Effacer la recherche"><Icon name="close" size={15}/></button>}
              </label>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {[{id:"recommended",label:"À découvrir"},{id:"popular",label:"Populaires"},{id:"recent",label:"Récents"}].map((mode) => <button key={mode.id} onClick={() => setDiscoverMode(mode.id)} className={`shrink-0 rounded-full px-4 py-2 text-[10px] font-extrabold transition ${discoverMode===mode.id?"bg-[#191b20] text-white":"border border-[var(--adaptive-border)] bg-[var(--adaptive-raised)] text-[var(--adaptive-muted)] hover:text-[var(--adaptive-ink)]"}`}>{mode.label}</button>)}
              </div>
            </div>

            {discoverError && <div role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/5 p-4 text-xs text-red-600">{discoverError} <button onClick={()=>setDiscoverRefresh((value)=>value+1)} className="ml-2 font-bold underline">Réessayer</button></div>}
            {discoverLoading && <div className="rounded-2xl border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-6 text-center text-xs text-[var(--adaptive-muted)]"><span className="mr-2 inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px]"/>Recherche dans les contenus publics…</div>}

            {discoverData.topics.length > 0 && <section>
              <div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[var(--adaptive-muted)]">Sujets en circulation</p><h2 className="mt-1 text-lg font-black">Hashtags actifs</h2></div><span className="text-[9px] text-[var(--adaptive-muted)]">30 derniers jours · publications publiques</span></div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {discoverData.topics.map((topic) => <button key={topic.tag} onClick={() => setDiscoverQuery(`#${topic.tag}`)} className="rounded-2xl border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-3 text-left transition hover:-translate-y-0.5 hover:border-[var(--adaptive-muted)]"><b className="block truncate text-sm">#{topic.tag}</b><small className="mt-1 block text-[9px] text-[var(--adaptive-muted)]">{topic.postsCount} publication(s)</small></button>)}
              </div>
            </section>}

            {discoverData.creators.length > 0 && <section>
              <div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[var(--adaptive-muted)]">La communauté</p><h2 className="mt-1 text-lg font-black">Créateurs à découvrir</h2></div><span className="text-[9px] text-[var(--adaptive-muted)]">Profils actifs</span></div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {discoverData.creators.map((creator) => {
                  const person = { id:String(creator.id), username:creator.username, name:creator.display_name || creator.username || "Membre", handle:creator.username ? `@${creator.username}` : "", avatar:creator.avatar_url || "", bio:creator.bio || "", followersCount:Number(creator.followers_count || 0), role:creator.role || "user", accountType:creator.account_type || "personal", subscriptionTier:creator.subscription_tier || "free", verificationStatus:creator.verification_status || "none", identityBadges:Array.isArray(creator.identity_badges) ? creator.identity_badges : [], serverBacked:true };
                  return <article key={person.id} className="flex min-w-0 items-center gap-2 rounded-2xl border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-3 transition hover:border-[var(--adaptive-muted)]">
                    <button type="button" onClick={()=>void openAccount(person)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <Avatar person={person} size="h-10 w-10"/>
                      <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-1.5"><b className="block truncate text-xs">{person.name}</b><IdentityBadgeList identity={person} compact/></span><small className="block truncate text-[9px] text-[var(--adaptive-muted)]">{person.handle}</small><IdentityTypePill accountType={person.accountType}/><small className="mt-1 block text-[9px] text-[var(--adaptive-muted)]">{formatCount(person.followersCount)} abonné(s)</small></span>
                    </button>
                    <button type="button" onClick={()=>void startConversation(person)} aria-label={`Envoyer un message à ${person.name}`} title={`Message à ${person.name}`} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--adaptive-border)] bg-[var(--adaptive-raised)] px-3 text-[9px] font-extrabold text-[var(--adaptive-ink)] transition hover:border-[var(--adaptive-muted)]"><Icon name="message" size={14}/><span>Ouvrir Messages</span></button>
                  </article>;
                })}
              </div>
            </section>}

            <section>
              <div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[var(--adaptive-muted)]">Le fil public</p><h2 className="mt-1 text-lg font-black">Publications à explorer</h2></div><span className="text-[9px] text-[var(--adaptive-muted)]">{discoverData.posts.length} résultat(s)</span></div>
              <div className="space-y-3">
                {discoverData.posts.map((post) => <article key={post.id} className="rounded-[22px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-4 shadow-[0_8px_28px_rgba(0,0,0,.045)] sm:p-5">
                  <div className="flex items-center gap-3"><button onClick={()=>void openAccount({...post.author,serverBacked:true})} className="flex min-w-0 flex-1 items-center gap-2.5 text-left"><Avatar person={post.author} size="h-9 w-9"/><span className="min-w-0"><span className="flex flex-wrap items-center gap-1.5"><b className="block truncate text-xs">{post.author?.name || "Membre SOCIALITY"}</b><IdentityBadgeList identity={post.author} compact/><IdentityTypePill accountType={post.author?.accountType}/></span><small className="block truncate text-[9px] text-[var(--adaptive-muted)]">{post.author?.handle || "@membre"} · {post.time}</small></span></button><div className="ml-auto flex items-center gap-2"><span className="rounded-full border border-[var(--adaptive-border)] px-2.5 py-1 text-[8px] font-bold text-[var(--adaptive-muted)]">PUBLIC</span>{serverAuthStatus==="authenticated"&&<button onClick={()=>void hideDiscoverPost(post)} className="rounded-full border border-[var(--adaptive-border)] px-2.5 py-1 text-[8px] font-bold text-[var(--adaptive-muted)] hover:text-red-500" aria-label="Masquer cette publication">Masquer</button>}</div></div>
                  <button onClick={()=>{setProfilePostDetail(post);setModal("profile-post");}} className="mt-3 block w-full whitespace-pre-wrap text-left text-sm leading-6">{post.text || "Publication SOCIALITY"}</button>
                  <div className="mt-4 flex items-center gap-4 border-t border-[var(--adaptive-border)] pt-3"><button onClick={()=>void toggleLike(post)} className={`inline-flex items-center gap-2 text-[10px] font-bold ${liked[post.id] || post.likedByMe ? "text-rose-500" : "text-[var(--adaptive-muted)]"}`}><Icon name="heart" size={16}/>{formatCount(post.likes || 0)} J'aime</button><button onClick={()=>{setProfilePostDetail(post);setModal("profile-post");}} className="inline-flex items-center gap-2 text-[10px] font-bold text-[var(--adaptive-muted)]"><Icon name="comment" size={16}/>{formatCount(post.comments || 0)} commentaires</button><button onClick={()=>void startConversation({...post.author,serverBacked:true})} className="ml-auto inline-flex items-center gap-1.5 text-[10px] font-bold text-[var(--adaptive-muted)]"><Icon name="message" size={13}/> Message</button><button onClick={()=>void openAccount({...post.author,serverBacked:true})} className="text-[10px] font-bold text-[var(--adaptive-muted)]">Voir le profil <Icon name="arrow" size={12} className="ml-1 inline"/></button></div>
                </article>)}
                {!discoverLoading && discoverData.posts.length===0 && <div className="rounded-[22px] border border-dashed border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-9 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--adaptive-raised)]"><Icon name="explore" size={22}/></span><h3 className="mt-3 text-sm font-black">Pas encore de contenu correspondant</h3><p className="mx-auto mt-1 max-w-sm text-[10px] leading-5 text-[var(--adaptive-muted)]">Les résultats proviennent des publications publiques réellement disponibles. Essaie un autre mot-clé ou reviens après de nouvelles publications.</p></div>}
              </div>
              {discoverHasMore&&<div className="flex justify-center pt-2"><button onClick={()=>void loadMoreDiscover()} disabled={discoverLoadingMore} className="rounded-full border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] px-6 py-3 text-[10px] font-extrabold text-[var(--adaptive-ink)] disabled:opacity-50">{discoverLoadingMore?"Chargement…":"Charger plus de publications"}</button></div>}
            </section>
            <p className="pb-3 text-center text-[9px] text-[var(--adaptive-muted)]">Les sujets, les créateurs et les publications sont calculés à partir des données publiques SOCIALITY ; aucun contenu de démonstration n'est ajouté.</p>
          </section>}

          {page === "Réels" && <section className="reels-fullscreen relative h-[100dvh] w-screen max-w-none overflow-hidden bg-[#050505] text-white">
            <div ref={reelsFeedRef} className="reels-snap-feed absolute inset-0 h-full w-full snap-y snap-mandatory overflow-y-auto overscroll-contain" onScroll={handleReelsScroll}>
              {filteredReels.map((reel, index) => <article key={reel.id} onDoubleClick={(event) => handleReelDoubleTap(event, reel)} className="reel-canvas-card group relative h-[100dvh] min-h-[100dvh] w-full snap-start snap-always overflow-hidden bg-transparent text-white">
                {reel.mediaType === "video" ? <SocialityReelVideo
                  mediaRef={(node) => { if (node) { reelVideoRefs.current[reel.id] = node; node.playbackRate = reel.playbackSpeed || 1; } else delete reelVideoRefs.current[reel.id]; }}
                  src={reel.image}
                  compatibleSrc={reel.compatibleImage}
                  fallbackSrc={reel.originalImage || reel.image}
                  muted={reelsMuted}
                  autoPlay={index === activeReelIndex && !reelPaused}
                  controls
                  playsInline
                  loop
                  onPlay={() => { if (index === activeReelIndex) setReelPaused(false); }}
                  onPause={() => { if (index === activeReelIndex && page === 'Réels') setReelPaused(true); }}
                  preload={index === activeReelIndex ? "auto" : index === activeReelIndex + 1 ? "metadata" : "none"}
                  onLoadedData={() => setReelPlaybackErrors((current) => {
                    if (!current[reel.id]) return current;
                    const next = { ...current };
                    delete next[reel.id];
                    return next;
                  })}
                  onError={(event) => setReelPlaybackErrors((current) => ({ ...current, [reel.id]: event.currentTarget.error?.code || "MEDIA_LOAD_FAILED" }))}
                  style={{ filter: reel.filter || "none" }}
                  className="reel-media-frame absolute inset-0 h-full w-full object-cover"
                /> : <img src={reel.image} alt={reel.title} loading={index < 2 ? "eager" : "lazy"} className="reel-backdrop reel-media-frame absolute inset-0 h-full w-full object-cover"/>}
                {reelPlaybackErrors[reel.id] && <div className="absolute inset-x-8 top-1/2 z-20 mx-auto flex max-w-[320px] -translate-y-1/2 flex-col items-center rounded-2xl border border-white/15 bg-black/75 p-5 text-center shadow-2xl backdrop-blur-xl" role="alert"><p className="text-sm font-extrabold text-white">Cette vidéo ne peut pas être lue.</p><p className="mt-1 text-[10px] leading-4 text-white/65">Vérifie la connexion ou réessaie le chargement du média.</p><button type="button" onClick={(event) => { event.stopPropagation(); retryReelPlayback(reel.id); }} className="mt-3 rounded-full bg-white px-4 py-2 text-[10px] font-extrabold text-black">Réessayer</button></div>}
                <div className="reel-media-shade pointer-events-none absolute inset-0 bg-gradient-to-b from-black/42 via-transparent to-black/70"/>
                <div className="reel-media-shade pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,transparent_25%,rgba(0,0,0,.25)_100%)]"/>
                {reelLikeBurst === String(reel.id) && <div className="sociality-reel-like-burst pointer-events-none absolute inset-0 z-20 flex items-center justify-center" aria-hidden="true"><Icon name="heart" size={92} className="fill-current text-white drop-shadow-[0_10px_30px_rgba(0,0,0,.4)]"/></div>}

                <div className="reels-topbar absolute inset-x-0 top-0 z-10 px-4 pt-[max(18px,env(safe-area-inset-top))] sm:px-6">
                  <div className="flex items-center justify-between gap-3">
                    <button onClick={() => goTo("Accueil")} className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white shadow-[0_4px_22px_rgba(0,0,0,.35)] backdrop-blur-xl transition hover:bg-black/70" aria-label="Retour à l'accueil"><Icon name="back" size={18}/></button>
                    <div className="flex items-center gap-5 rounded-full border border-white/10 bg-black/20 px-4 py-2 backdrop-blur-xl">
                      {["Abonnements", "Pour toi"].map((tab) => <button key={tab} onClick={() => { setReelFeedTab(tab); setActiveReelIndex(0); setReelPaused(false); lastRecordedReel.current = null; }} className={`relative pb-0.5 text-[12px] font-extrabold transition ${reelFeedTab === tab ? "text-white" : "text-white/55 hover:text-white"}`}>{tab}{reelFeedTab === tab && <span className="absolute -bottom-1 left-0 right-0 mx-auto h-[2px] w-6 rounded-full bg-white"/>}</button>)}
                    </div>
                    <button type="button" onClick={() => openVideoStudio()} className="flex h-10 items-center gap-2 rounded-full border border-white/25 bg-white px-3.5 text-[10px] font-black text-[#171923] shadow-lg" aria-label="Créer un Réel"><Icon name="plus" size={15}/><span>Créer</span></button>
                  </div>
                  <div className="mt-3 flex gap-2 overflow-x-auto pb-1 reels-category-rail">{["Tout", "Lifestyle", "Sport", "Gaming", "Créativité", "Voyage", "Musique"].map((item) => <button key={item} onClick={() => { setReelCategory(item); setActiveReelIndex(0); setReelPaused(false); lastRecordedReel.current = null; }} className={`shrink-0 rounded-full border px-3 py-1.5 text-[9px] font-bold backdrop-blur-xl transition ${reelCategory === item ? "border-white bg-white text-[#191923]" : "border-white/20 bg-black/25 text-white/85 hover:bg-black/45"}`}>{item}</button>)}</div>
                </div>

                <div className="reel-info-panel pointer-events-none absolute bottom-[calc(112px+env(safe-area-inset-bottom))] left-4 right-[90px] z-10 sm:left-6 sm:right-[102px]">
                  <div className="mb-3 flex items-center gap-2.5">
                    <button onClick={(event)=>{event.stopPropagation();openAccount(reel.author);}} className="pointer-events-auto flex min-w-0 items-center gap-2.5 text-left"><Avatar person={reel.author} size="h-10 w-10" ring/><span className="min-w-0"><span className="flex flex-wrap items-center gap-1.5"><span className="block truncate text-[12px] font-extrabold text-white drop-shadow">{reel.author?.nickname || reel.author?.name || "Créateur"}</span><IdentityBadgeList identity={reel.author} compact/>{reel.author?.verified && !(reel.author?.verificationStatus === "verified" || reel.author?.identityBadges?.includes("verified")) ? <span className="text-[10px] text-sky-300">✓</span> : null}</span><span className="block truncate text-[9px] text-white/70">{reel.author?.handle || "@creator"}</span></span></button>
                    <button onClick={(event) => { event.stopPropagation(); toggleFollow(reel.author); }} className={`pointer-events-auto rounded-full border px-3 py-1.5 text-[9px] font-extrabold backdrop-blur ${following[reel.author?.name] ? "border-white/30 bg-white/15 text-white" : "border-white/70 bg-white text-[#1d1c25]"}`}>{following[reel.author?.name] ? "Abonné" : "Suivre"}</button>
                  </div>
                  <h2 className="mb-1 line-clamp-2 text-[15px] font-extrabold leading-5 text-white drop-shadow">{reel.title}</h2>
                  <p className="line-clamp-2 text-[11px] leading-[1.45] text-white/90 drop-shadow">{reel.description || "Découvre ce moment partagé sur SOCIALITY."}</p>
                  <div className="mt-3 flex items-center gap-2 text-[10px] text-white/85"><span className="text-sm">♫</span><span className="max-w-[220px] truncate">{reel.audio || `Son original · ${reel.author?.name || "SOCIALITY"}`}</span><span className="text-white/45">·</span><span>{wellbeingSettings.hideViewCounts ? "Vues masquées" : `${reel.views} vues`}</span></div>
                </div>

                <div className="reel-action-rail absolute bottom-[calc(118px+env(safe-area-inset-bottom))] right-3 z-10 flex flex-col items-center gap-[18px] sm:right-5">
                  <div className="relative mb-1">
                    <Avatar person={reel.author} size="h-11 w-11" ring/>
                    {!following[reel.author?.name] && <button onClick={(event) => { event.stopPropagation(); toggleFollow(reel.author); }} className="absolute -bottom-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-[#a985ff] text-white shadow-lg" aria-label="Suivre ce créateur"><Icon name="plus" size={13}/></button>}
                  </div>
                  <button onClick={(event) => { event.stopPropagation(); void toggleReelLike(reel); }} className={`reel-action-item flex min-w-[52px] flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-black/35 px-2.5 py-2 drop-shadow backdrop-blur-xl ${(reelLikes[reel.id] ?? reel.likedByMe) ? "text-[#ff789c]" : "text-white"}`} aria-label="J'aime"><Icon name="heart" size={29} className={(reelLikes[reel.id] ?? reel.likedByMe) ? "fill-current" : ""}/><small className="text-[9px] font-bold text-white">{wellbeingSettings.hideLikeCounts ? "J’aime" : formatCount(reel.likes || 0)}</small></button>
                  <button onClick={(event) => { event.stopPropagation(); setActiveReel(reel); setReelCommentDraft(""); setReelReplyTo(null); setModal("reel-comments"); void loadReelComments(reel); }} className="reel-action-item flex min-w-[52px] flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-black/35 px-2.5 py-2 text-white drop-shadow backdrop-blur-xl" aria-label="Commentaires"><Icon name="comment" size={27}/><small className="text-[9px] font-bold text-white">{formatCount(reel.comments || (reelComments[reel.id] || []).length || 0)}</small></button>
                  <button onClick={(event) => { event.stopPropagation(); void toggleReelSave(reel); }} className={`reel-action-item flex min-w-[52px] flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-black/35 px-2.5 py-2 drop-shadow backdrop-blur-xl ${(saved[reel.postId] ?? reel.savedByMe) ? "text-[#c9b5ff]" : "text-white"}`} aria-label={(saved[reel.postId] ?? reel.savedByMe) ? "Retirer des favoris" : "Ajouter aux favoris"} title={(saved[reel.postId] ?? reel.savedByMe) ? "Retirer des favoris" : "Ajouter aux favoris"}><Icon name="bookmark" size={25} className={(saved[reel.postId] ?? reel.savedByMe) ? "fill-current" : ""}/><small className="text-[9px] font-bold text-white">{(saved[reel.postId] ?? reel.savedByMe) ? "Enregistré" : "Enregistrer"}</small></button>
                  <button onClick={(event) => { event.stopPropagation(); void shareReel(reel); }} className="reel-action-item flex min-w-[52px] flex-col items-center gap-1.5 rounded-2xl border border-white/15 bg-black/35 px-2.5 py-2 text-white drop-shadow backdrop-blur-xl" aria-label="Partager"><Icon name="share" size={24}/><small className="text-[9px] font-bold text-white">Partager</small></button>{(() => { const sourcePost = reelServerPosts.find((item) => canonicalPostId(item) === canonicalPostId(reel.postId)); return sourcePost && isOwnedServerPost(sourcePost) ? <button type="button" onClick={(event) => { event.stopPropagation(); setReelPaused(true); reelVideoRefs.current?.[reel.id]?.pause?.(); void deletePost(sourcePost); }} disabled={!!deletingPostIds[String(reel.postId)]} className="flex flex-col items-center gap-1 text-rose-100 drop-shadow disabled:opacity-40" aria-label="Supprimer ce Réel"><Icon name="trash" size={23}/><small className="text-[9px] font-bold text-white">Supprimer</small></button> : null; })()}
                  <button onClick={(event) => { event.stopPropagation(); setReelsMuted((value) => !value); }} className="mt-1 flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/25 text-white backdrop-blur-xl" aria-label={reelsMuted ? "Activer le son" : "Couper le son"}><span className="text-base">{reelsMuted ? "🔇" : "♫"}</span></button>
                </div>

                <div className="reels-swipe-hint pointer-events-none absolute bottom-[calc(106px+env(safe-area-inset-bottom))] left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 text-[8px] font-bold tracking-wide text-white/85 backdrop-blur-xl">Glisse vers le haut · J’aime · Commenter · Enregistrer</div>
                <div className="pointer-events-none absolute bottom-[102px] left-0 right-0 z-[9] h-[2px] bg-white/20"><div className="h-full bg-white/90" style={{ width: `${index === activeReelIndex ? 32 : 0}%` }}/></div>
                {index === activeReelIndex && reelPaused && reel.mediaType === "video" && <div className="pointer-events-none absolute inset-0 z-[8] flex items-center justify-center"><span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/35 bg-black/35 text-white backdrop-blur"><Icon name="play" size={28}/></span></div>}
              </article>)}
              {filteredReels.length === 0 && (reelsLoadStatus === "idle" || reelsLoadStatus === "loading") && <div className="flex h-full w-full items-center justify-center p-8 text-center text-sm text-white/80" role="status" aria-live="polite"><div><div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white"/><b>Chargement des Réels…</b><p className="mt-2 text-xs text-white/55">Récupération des vidéos disponibles.</p></div></div>}
              {filteredReels.length === 0 && reelsLoadStatus === "error" && <div className="flex h-full w-full items-center justify-center p-8 pt-20 text-center text-sm text-white/80" role="alert"><div className="max-w-[340px]"><div className="mb-3 text-3xl">⚠</div><b>Le flux Réels n'a pas pu être chargé.</b><p className="mt-2 text-xs leading-5 text-white/60">{reelsLoadError || "Le service vidéo est momentanément indisponible."}</p><div className="mt-4 flex flex-wrap items-center justify-center gap-2"><button type="button" onClick={() => { setActiveReelIndex(0); setReelsRetryToken((value) => value + 1); }} className="rounded-full bg-white px-5 py-2.5 text-xs font-extrabold text-[#171923]">Réessayer</button><button type="button" onClick={() => { Object.values(reelVideoRefs.current).forEach((video) => video?.pause?.()); setReelPaused(true); setModal(""); setPage("Accueil"); }} className="rounded-full border border-white/30 bg-black/65 px-5 py-2.5 text-xs font-extrabold text-white">Retour à l’accueil</button></div><p className="mt-3 text-[10px] text-white/45">Astuce : Échap ou Alt + ← permet aussi de quitter les Réels.</p></div></div>}
              {filteredReels.length === 0 && reelsLoadStatus === "ready" && <div className="flex h-full w-full items-center justify-center p-8 text-center text-sm text-white/80"><div><div className="mb-3 text-3xl">🎬</div><b>Aucun Réel disponible pour le moment.</b><p className="mt-2 text-xs text-white/60">Les vidéos publiées apparaîtront ici dès qu'elles seront disponibles.</p><button onClick={openVideoStudio} className="mt-4 rounded-full bg-white px-5 py-2.5 text-xs font-extrabold text-[#171923]">Créer un Réel</button></div></div>}
              {filteredReels.length > 0 && reelsLoadingMore && <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/60 px-3 py-1.5 text-[9px] text-white/75">Chargement de la suite…</div>}
              {filteredReels.length > 0 && reelsLoadError && !reelsLoadingMore && <div className="absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full border border-amber-200/20 bg-black/80 px-3 py-2 text-center text-[9px] text-white shadow-xl"><span>{reelsLoadError}</span><button type="button" onClick={()=>void loadMoreReels()} className="ml-2 font-black underline">Réessayer</button></div>}
            </div>
            {!filteredReels.length ? null : <div className="pointer-events-none absolute bottom-[106px] left-1/2 z-10 -translate-x-1/2 text-[8px] font-semibold uppercase tracking-[.22em] text-white/40">Glisse pour la suite</div>}
          </section>}

          {page === "Messages" && <>
            <SectionTitle eyebrow="Ta messagerie" title="Messages" subtitle="Tes conversations, au même endroit." action={<div className="flex items-center gap-2"><button onClick={() => void openMessageRequests()} aria-label="Demandes de messages" title="Demandes de messages" className="relative flex h-10 items-center gap-2 rounded-full border border-[#343b48] bg-[#171c26] px-3 text-[10px] font-bold text-[#cbbaff] transition hover:border-[#a78bfa]/60"><Icon name="mail" size={15}/> Demandes{messageRequests.some((item) => item.status === "pending" && item.direction === "incoming") && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#a78bfa] ring-2 ring-[#171c26]"/>}</button><button onClick={openGroupCreator} aria-label="Créer un groupe" title="Nouveau groupe" className="flex h-10 w-10 items-center justify-center rounded-full border border-[#343b48] bg-[#171c26] text-[#aeb8c8] transition hover:border-[#a78bfa]/60 hover:bg-[#2b2442] hover:text-[#cbbaff]"><Icon name="users" size={17}/></button><button onClick={() => setModal("new-message")} className="flex h-10 items-center gap-2 rounded-full bg-[#a78bfa] px-3.5 text-xs font-extrabold text-white shadow-[0_5px_14px_rgba(121,87,232,.18)]"><Icon name="edit" size={15}/> Nouveau</button></div>}/>
            <section className="sociality-messages-notes sociality-notes-panel mb-4 overflow-hidden rounded-[24px] border border-[#343b48] bg-[#111419] p-4 shadow-[0_4px_20px_rgba(0,0,0,.18)] sm:p-5"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-xs font-extrabold">Notes</h2><button onClick={() => { setNoteDraft(notes.find((note) => note.personId === "me")?.text || ""); setModal("note"); }} className="sociality-note-add text-[10px] font-bold">Ajouter une note +</button></div><div className="sociality-note-strip flex gap-3 overflow-x-auto pb-1"><button onClick={() => { setNoteDraft(notes.find((note) => note.personId === "me")?.text || ""); setModal("note"); }} className="sociality-note-card flex w-[68px] min-w-[68px] shrink-0 flex-col items-center gap-2 rounded-2xl px-1.5 py-2"><span className="relative flex h-[56px] w-[56px] items-center justify-center rounded-full bg-[#2b2442] text-[#a78bfa]"><Avatar person={profile} size="h-[50px] w-[50px]"/><span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#11151c] bg-[#a78bfa] text-white"><Icon name="plus" size={11}/></span></span><span className="max-w-[64px] truncate text-[10px] font-semibold">{notes.find((note) => note.personId === "me" && (algorithmNow === 0 || algorithmNow - note.createdAt < 24 * 60 * 60 * 1000))?.text || "Ta note"}</span></button>{chatContacts.filter((person) => notes.some((entry) => entry.personId === person.id && (algorithmNow === 0 || algorithmNow - entry.createdAt < 24 * 60 * 60 * 1000))).map((person) => { const note = notes.find((entry) => entry.personId === person.id && (algorithmNow === 0 || algorithmNow - entry.createdAt < 24 * 60 * 60 * 1000)); return <button key={person.id} onClick={() => startConversation(person)} className="sociality-note-card flex w-[68px] min-w-[68px] shrink-0 flex-col items-center gap-2 rounded-2xl px-1.5 py-2"><span className="relative"><Avatar person={person} size="h-[56px] w-[56px]"/><span className="absolute -bottom-1 left-1/2 max-w-[72px] -translate-x-1/2 truncate whitespace-nowrap rounded-full border border-[#11151c] bg-[#2b2442] px-2 py-0.5 text-[8px] font-bold text-[#c9baff]">{note.text}</span></span><span className="mt-1 max-w-[64px] truncate text-[10px] font-semibold">{person.name}</span></button>; })}</div></section>

            <section className={`sociality-messaging-shell sociality-messages-workspace grid min-h-[min(70svh,760px)] overflow-hidden rounded-[24px] border border-[#343b48] bg-[#171c26] shadow-[0_4px_24px_rgba(32,26,50,.04)] md:min-h-[590px] md:grid-cols-[310px_minmax(0,1fr)] ${mobileChatOpen ? "is-chat-open" : ""}`}>
              <aside className={`${mobileChatOpen ? "hidden md:flex" : "flex"} min-h-0 flex-col border-r border-[#303743]`}>
                <div className="border-b border-[#303743] p-4"><div className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-extrabold">Boîte de réception</h2><p className="mt-0.5 text-[10px] text-[#9daabc]">{chatContacts.length} conversations</p></div><button onClick={() => setModal("new-message")} className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#302744] text-[#a78bfa] hover:bg-[#342b50]" aria-label="Nouvelle conversation"><Icon name="edit" size={17}/></button></div><div className="flex h-10 items-center gap-2 rounded-xl bg-[#202631] px-3"><Icon name="search" size={16} className="text-[#9ba8ba]"/><input value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Rechercher une discussion" className="w-full bg-transparent text-xs outline-none"/></div><div className="mt-3 flex gap-1 overflow-x-auto">{["Tout", "Non lus", "Groupes", "Épinglés", "Archivés"].map((tab) => <button key={tab} onClick={() => setMessagesTab(tab)} className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold ${messagesTab === tab ? "bg-[#eee9fb] text-[#604da1]" : "text-[#858b99] hover:bg-[#f3f1f8]"}`}>{tab}</button>)}<button onClick={() => setModal("new-message")} className="shrink-0 rounded-full bg-[#9475e8] px-3 py-1.5 text-[10px] font-bold text-white">Personnes</button></div></div>
                <div className="min-h-0 flex-1 overflow-y-auto">{filteredConversations.map((person) => { const last = lastMessage(person.id); return <button key={person.id} onClick={() => { setActiveChat(person.id); setMobileChatOpen(true); setUnread((current) => ({ ...current, [person.id]: 0 })); }} className={`flex w-full items-center gap-3 border-b border-[#252c37] px-4 py-3.5 text-left transition ${activeChat === person.id ? "bg-[#29233f]" : "hover:bg-[#191e28]"}`}><Avatar person={person} size="h-11 w-11" online={person.online}/><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><b className="truncate text-xs text-[#e7eaf2]">{contactNicknames[person.id] || person.name}</b><small className="shrink-0 text-[9px] text-[#9ba8ba]">{last?.time || ""}</small></span><span className="mt-1 flex items-center justify-between gap-2"><span className={`truncate text-[10px] ${unread[person.id] ? "font-bold text-[#c3c9d5]" : "text-[#9daabc]"}`}>{last?.from === "me" ? "Vous : " : last?.sender ? `${last.sender} : ` : ""}{last?.text || "Démarrer une conversation"}</span>{unread[person.id] > 0 && <span className="flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#a78bfa] px-1 text-[9px] font-extrabold text-white">{unread[person.id]}</span>}</span></span></button>; })}{filteredConversations.length === 0 && <p className="p-6 text-center text-xs text-[#9daabc]" role={messagesLoadError ? "alert" : undefined}>{messagesLoadError ? `Messagerie indisponible : ${messagesLoadError}` : "Aucune conversation trouvée."}</p>}</div>
              </aside>

              <div className={`sociality-chat-pane ${mobileChatOpen ? "flex" : "hidden md:flex"} min-h-[min(70svh,760px)] min-w-0 flex-col bg-[#141923] md:min-h-[590px]`}>
                {activePerson ? <>
                <div className="sociality-chat-header flex items-center gap-3 border-b border-[#303743] bg-[#171c26] px-4 py-3.5 sm:px-5"><button onClick={() => setMobileChatOpen(false)} className="mr-1 rounded-lg p-1 text-[#a8b3c4] hover:bg-[#222934] md:hidden" aria-label="Retour aux conversations"><Icon name="back" size={20}/></button><button onClick={()=>activePerson.group?(setGroupInfoTarget(activePerson),setModal("group-info")):openAccount(activePerson)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><Avatar person={activePerson} size="h-10 w-10" online={activePerson.online}/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-extrabold">{contactNicknames[activePerson.id] || activePerson.name}</span><span className="block text-[10px] text-emerald-600">{activePerson.group ? "Espace de groupe" : activePerson.online ? "En ligne" : "Vu récemment"}</span></span></button><button onClick={() => openCallPreview("audio")} className="flex h-9 w-9 items-center justify-center rounded-xl text-[#a8b3c4] transition hover:bg-[#222934] hover:text-[#cbbaff]" aria-label="Appel audio" title="Appel audio"><Icon name="phone" size={17}/></button><button onClick={() => openCallPreview("vidéo")} className="flex h-9 w-9 items-center justify-center rounded-xl text-[#a8b3c4] transition hover:bg-[#222934] hover:text-[#cbbaff]" aria-label="Appel vidéo" title="Appel vidéo"><Icon name="videoCamera" size={18}/></button><button onClick={() => { togglePinChat(activeChat); notify(pinnedChats[activeChat] ? "Conversation désépinglée." : "Conversation épinglée."); }} className={`flex h-9 w-9 items-center justify-center rounded-xl transition hover:bg-[#222934] ${pinnedChats[activeChat] ? "text-[#cbbaff]" : "text-[#a8b3c4]"}`} title={pinnedChats[activeChat] ? "Désépingler" : "Épingler"} aria-label="Épingler"><Icon name="pin" size={17}/></button><button onClick={() => { if (activePerson.group) { setGroupInfoTarget(activePerson); setModal("group-info"); } else { toggleArchiveChat(activeChat); setMobileChatOpen(false); notify("Conversation archivée sur cet appareil."); } }} className="flex h-9 w-9 items-center justify-center rounded-xl text-[#a8b3c4] transition hover:bg-[#222934] hover:text-[#cbbaff]" title={activePerson.group ? "Informations du groupe" : "Archiver"} aria-label={activePerson.group ? "Informations du groupe" : "Archiver"}><Icon name={activePerson.group ? "info" : "archive"} size={18}/></button></div>
                <div className={`sociality-chat-history flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 sm:p-5 ${resolvedTheme === "light" ? "bg-[#FAFAFA] text-[#171717]" : "bg-[#080808] text-[#FFFFFF]"}`}>{currentMessages.length === 0 && <div className="m-auto max-w-[240px] text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2b2442] text-[#a78bfa]"><Icon name="message" size={22}/></span><p className="mt-3 text-sm font-extrabold">La conversation commence ici.</p><p className="mt-1 text-xs leading-5 text-[#9daabc]">Envoie un premier message à {activePerson.name}.</p></div>}{currentMessages.map((message) => <div key={message.id} className={`flex ${message.system ? "justify-center" : message.from === "me" ? "justify-end" : "justify-start"}`}><div className={message.system ? "max-w-[90%]" : "max-w-[82%]"}><div className={`rounded-[19px] px-4 py-3 text-[13px] leading-5 shadow-[0_2px_8px_rgba(32,26,50,.035)] ${message.system ? "rounded-full bg-[#222934] px-4 py-2 text-center text-[10px] text-[#9daabc]" : message.from === "me" ? "rounded-br-md bg-[#a78bfa] text-white" : "rounded-bl-md border border-[#343b48] bg-[#171c26] text-[#c5cbd7]"}`}>{message.sender && <p className="mb-1 text-[10px] font-extrabold text-[#a78bfa]">{message.sender}</p>}{message.text}</div>{message.attachment && <div className="mt-2">{message.attachment.url ? (message.attachment.type?.startsWith("image/") ? <img src={message.attachment.url} alt="Pièce jointe" className="max-h-48 rounded-xl"/> : message.attachment.type?.startsWith("video/") ? <video src={message.attachment.url} controls className="max-h-48 rounded-xl"/> : <audio src={message.attachment.url} controls className="max-w-full"/>) : <div className="rounded-xl border border-[#7b6570]/30 bg-[#332831] px-3 py-2 text-[10px] text-[#e9cbd5]">Pièce jointe introuvable sur cet appareil.</div>}</div>}{message.replyTo && <p className="mt-1 text-[9px] opacity-70">↳ Réponse à un message</p>}<p className={`mt-1 text-[9px] text-[#9ba8ba] ${message.system ? "hidden" : message.from === "me" ? "text-right" : "text-left"}`}>{message.time}{message.edited ? " · modifié" : ""}{message.from === "me" ? (message.status === "read" ? " · Vu" : message.status === "delivered" ? " · Distribué" : " · Envoyé") : ""}{message.expiresAt ? " · éphémère" : ""}</p><div className={`mt-1 flex flex-wrap gap-2 ${message.from === "me" ? "justify-end" : "justify-start"} ${message.system ? "hidden" : ""}`}><button onClick={() => notify("Les réponses citées seront ajoutées avec la prochaine évolution de la messagerie serveur.")} className="text-[9px] text-[var(--adaptive-muted)]">Répondre</button></div></div></div>)}<div ref={messageEndRef}/></div>
                <div className="sociality-chat-composer border-t border-[#303743] bg-[#171c26] p-3 sm:p-4">{replyingToMessage && <div className="mb-2 flex items-center justify-between rounded-xl bg-[#222934] px-3 py-2 text-[10px] text-[#c5cbd7]">Réponse à : {(replyingToMessage.text || "Pièce jointe").slice(0,60)}<button onClick={() => setReplyingToMessage(null)} className="text-[#a78bfa]">Annuler</button></div>}{editingMessage && <div className="mb-2 flex items-center justify-between rounded-xl bg-[#222934] px-3 py-2 text-[10px] text-[#c5cbd7]">Modification d'un message<button onClick={() => {setEditingMessage(null);setMessageDraft("");}} className="text-[#a78bfa]">Annuler</button></div>}{messageAttachment && <div className="mb-2 flex items-center justify-between rounded-xl bg-[#222934] px-3 py-2 text-[10px] text-[#c5cbd7]">📎 {messageAttachment.name}<button onClick={() => setMessageAttachment(null)} className="text-[#a78bfa]">Retirer</button></div>}<form onSubmit={sendMessage} className="sociality-chat-composer-form flex items-center gap-2"><button type="button" onClick={() => setMessageDraft((current) => `${current}${current ? " " : ""}😊`)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#9eabbd] transition hover:bg-[#28233a] hover:text-[#a78bfa]" aria-label="Ajouter un emoji"><Icon name="smile" size={19}/></button><label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#9eabbd] hover:bg-[#28233a]" title="Joindre un fichier">＋<input type="file" accept="image/*,video/*,audio/*" className="hidden" onChange={chooseMessageAttachment}/></label><input value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} placeholder="Écris un message..." enterKeyHint="send" autoComplete="off" aria-label="Écris un message" className="sociality-chat-input h-11 min-w-0 flex-1 rounded-full bg-[#222934] px-4 text-xs outline-none transition focus:ring-2 focus:ring-violet-100"/><button type="submit" disabled={!messageDraft.trim() && !messageAttachment} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#a78bfa] text-white shadow-[0_5px_14px_rgba(121,87,232,.2)] transition hover:bg-[#8f6cf0] disabled:cursor-not-allowed disabled:opacity-40" aria-label="Envoyer le message"><Icon name="send" size={17}/></button></form><div className="mt-2 flex justify-end"><button type="button" onClick={() => notify("L'expiration automatique des messages doit être gérée côté serveur et n'est pas encore activée.")} className="text-[9px] font-bold text-[var(--adaptive-muted)]">Messages éphémères · bientôt</button></div></div>

                </> : <div className="sociality-message-empty-state flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center">{messagesLoadError === "Ouverture de la conversation…" ? <><span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[.05] text-[#cbbaff]"><span className="h-6 w-6 animate-spin rounded-full border-2 border-white/25 border-t-white"/></span><h3 className="mt-4 text-sm font-extrabold text-white">Ouverture de la conversation</h3><p className="mt-2 max-w-[260px] text-xs leading-5 text-white/55">SOCIALITY prépare ton espace de discussion…</p></> : <><span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[.05] text-[#ed91b1]"><Icon name="message" size={24}/></span><h3 className="mt-4 text-sm font-extrabold text-white">{messagesLoadError ? "Conversation impossible à ouvrir" : "Choisis une conversation"}</h3><p className="mt-2 max-w-[260px] text-xs leading-5 text-white/55">{messagesLoadError || "Tes discussions apparaîtront ici. Tu peux commencer par une nouvelle conversation."}</p><button onClick={() => setModal("new-message")} className="mt-4 rounded-full bg-[#ed91b1] px-4 py-2.5 text-xs font-extrabold text-[#241821]">Nouveau message</button></>}</div>}
              </div>
            </section>
          </>}

          {page === "Centre" && <>
            <SectionTitle eyebrow="SOCIALITY · MY CENTER" title="Ton Centre" subtitle="Les outils essentiels de ton univers, réunis au même endroit."/>
            <section className="mb-5 overflow-hidden rounded-[24px] border border-white/10 bg-[radial-gradient(circle_at_88%_8%,rgba(185,185,195,.18),transparent_34%),linear-gradient(120deg,#111214,#202126_64%,#101113)] p-4 shadow-[0_18px_50px_rgba(0,0,0,.2)] sm:p-5">
              <div className="flex flex-wrap items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-white"><Icon name="crown" size={24}/></span><div className="min-w-0 flex-1"><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/50">MY SOCIALITY</p><h2 className="mt-1 text-base font-black text-white">Ton espace, tes règles.</h2><p className="mt-1 text-[10px] text-white/60">ALGO · identité · création · confidentialité</p></div><button onClick={()=>goTo("Sociality Premium")} className="rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-[10px] font-extrabold text-white transition hover:bg-white/15">Découvrir Premium <Icon name="arrow" size={13} className="ml-1 inline"/></button></div>
            </section>
            <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {[
                {label:"ALGO",desc:"Ton fil et tes recommandations",icon:"spark",target:"ALGO Control"},
                {label:"Personnalisation",desc:"Thèmes, fonds et apparence",icon:"sliders",target:"Personnalisation"},
                {label:"F&T ID",desc:"Identité et permissions",icon:"user",target:"F&T ID"},
                {label:"Social Control",desc:"Temps et confidentialité",icon:"shield",target:"Social Control"},
                {label:"Creator Space",desc:"Publications et statistiques",icon:"chart",target:"Creator Space"},
                {label:"Studio vidéo",desc:"Monter et exporter tes vidéos",icon:"videoCamera",target:"Studio vidéo"},
                {label:"Communautés",desc:"Tes espaces et discussions",icon:"users",target:"Communautés"},
                {label:"Sociality Premium",desc:"Les outils avancés des créateurs",icon:"crown",target:"Sociality Premium"},
                ...(adminEnabled ? [{label:"Administration",desc:"Modération et activité",icon:"shield",target:"Administration"}] : [])
              ].map((item) => <button key={item.label} onClick={() => goTo(item.target)} className={`group rounded-[19px] border border-white/[.09] bg-white/[.035] p-3.5 text-left backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[.07] active:scale-[.98] ${item.target==="Sociality Premium"?"border-white/20 bg-[linear-gradient(135deg,rgba(255,255,255,.09),rgba(255,255,255,.025))]":""}`}><span className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[.055] text-white transition group-hover:bg-white/10 ${item.target==="Sociality Premium"?"shadow-[0_0_18px_rgba(255,255,255,.08)]":""}`}><Icon name={item.icon} size={19}/></span><b className="block text-[12px] font-extrabold text-white">{item.label}</b><small className="mt-1 block text-[9px] leading-4 text-white/50">{item.desc}</small></button>)}
            </div>
            <section className="rounded-[20px] border border-white/10 bg-white/[.035] p-4 backdrop-blur-xl"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-white/45">ALGO · MY FEED</p><h3 className="mt-1 text-sm font-extrabold text-white">Tes recommandations</h3><p className="mt-1 text-[10px] text-white/50">{algoPersonalization ? "Personnalisation active" : "Classement chronologique"} · {feedMode}</p></div><button onClick={() => goTo("ALGO Control")} className="rounded-full border border-white/15 bg-white/[.06] px-4 py-2 text-[10px] font-bold text-white transition hover:bg-white/10">Gérer ALGO</button></div><div className="mt-3 flex flex-wrap gap-2">{topInterests.map(([topic,score]) => <span key={topic} className="rounded-full border border-white/10 bg-white/[.05] px-3 py-1.5 text-[9px] text-white/70">{topic} · {Math.round(score)}</span>)}</div></section>
          </>}

          {page === "ALGO Control" && <>
            <SectionTitle eyebrow="ALGO · USER CONTROLLED FEED" title="ALGO Control Center" subtitle="Configure les règles de ton fil. Les réglages influencent le classement local de cette bêta." action={<button onClick={()=>setShowAlgoInfo(true)} className="rounded-full bg-[#a78bfa] px-4 py-2.5 text-[10px] font-extrabold text-white">Parler à ALGO</button>}/>
            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[#a78bfa]">MODE DU FIL</p><h2 className="mt-1 text-base font-black">Choisis ton expérience</h2></div><span className="rounded-full bg-[#2b2442] px-3 py-1.5 text-[9px] font-bold text-[#cbbaff]">{feedMode}</span></div><div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{[{name:"Pour toi",desc:"Recommandations personnalisées"},{name:"Abonnements",desc:"Publications des comptes suivis"},{name:"Amis",desc:"Relations réciproques"}].map(x=><button key={x.name} onClick={()=>{setFeedMode(x.name);setFeedTab(x.name==="Abonnements"?"Abonnements":"Pour toi");setAlgoChronological(false);goTo("Accueil");}} className={`rounded-2xl border p-3 text-left transition ${feedMode===x.name?"border-[#a78bfa] bg-[#2b2442]":"border-[#343b48] bg-[#202631] hover:border-[#7664a2]"}`}><b className="block text-[11px]">{x.name}</b><small className="mt-1 block text-[9px] text-[#9daabc]">{x.desc}</small></button>)}</div><div className="mt-3 flex flex-wrap items-center gap-2"><button onClick={()=>goTo("Découvrir")} className="rounded-full border border-[#6f5d95] bg-[#2b2442] px-3 py-2 text-[10px] font-bold text-[#d4c5ff]">Ouvrir Découverte</button><button onClick={()=>{setAlgoChronological(v=>!v);notify(algoChronological?"Classement personnalisé réactivé.":"Ordre chronologique activé.");}} className="rounded-full border border-[#343b48] bg-[#202631] px-3 py-2 text-[10px] font-bold text-[#c5cbd7]">{algoChronological?"Désactiver l'ordre chronologique":"Voir les plus récents"}</button></div><div className="mt-4 flex items-center justify-between rounded-xl bg-[#202631] p-3"><span><b className="block text-xs">Personnalisation ALGO</b><small className="text-[9px] text-[#9daabc]">Désactive le classement personnalisé à tout moment.</small></span><button onClick={()=>{setAlgoPersonalization(v=>!v);notify(algoPersonalization?"Personnalisation désactivée.":"Personnalisation activée.");}} className={`rounded-full px-3 py-2 text-[9px] font-extrabold ${algoPersonalization?"bg-[#a78bfa] text-white":"bg-[#3a4352] text-[#c5cbd7]"}`}>{algoPersonalization?"Activée":"Désactivée"}</button></div></section>
            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5"><h2 className="text-sm font-black">Intensité et fréquence</h2><label className="mt-4 block text-xs font-bold">Intensité des recommandations · {recommendationIntensity}%<input type="range" min="0" max="100" step="5" value={recommendationIntensity} onChange={e=>setRecommendationIntensity(Number(e.target.value))} className="mt-3 w-full accent-violet-400"/></label><label className="mt-4 block text-xs font-bold">Diversité du fil<select value={recommendationFrequency} onChange={e=>setRecommendationFrequency(e.target.value)} className="mt-2 w-full rounded-xl bg-[#202631] p-3 text-xs"><option value="low">Peu de nouveautés</option><option value="standard">Équilibrée</option><option value="high">Découverte fréquente</option></select></label><label className="mt-4 flex items-center justify-between rounded-xl bg-[#202631] p-3 text-xs font-bold">Afficher les contenus sponsorisés<input type="checkbox" checked={sponsoredPreferences.show} onChange={e=>setSponsoredPreferences(v=>({...v,show:e.target.checked}))} className="accent-violet-400"/></label><p className="mt-2 text-[9px] leading-4 text-[#8f9bad]">Les contenus sponsorisés ne sont affichés que lorsqu'une source publicitaire réelle est configurée.</p></section>
            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-black">Profils d'intérêts</h2><p className="mt-1 text-[10px] text-[#9daabc]">Passe d'un contexte de découverte à un autre.</p></div><button onClick={()=>{const name=window.prompt("Nom du nouveau profil d'intérêts ?");if(!name?.trim())return;const item={id:`interest-${Date.now()}`,name:name.trim(),scores:{...interestScores}};setInterestProfiles(v=>[...v,item]);setActiveInterestProfile(item.id);notify("Profil d'intérêts créé.");}} className="rounded-full border border-[#51456f] px-3 py-2 text-[9px] font-bold text-[#cbbaff]">＋ Nouveau profil</button></div><div className="mt-3 flex flex-wrap gap-2">{interestProfiles.map(item=><button key={item.id} onClick={()=>{setInterestProfiles(v=>v.map(x=>x.id===activeInterestProfile?{...x,scores:{...interestScores}}:x));setInterestScores({...item.scores});setActiveInterestProfile(item.id);}} className={`rounded-full px-3 py-2 text-[9px] font-bold ${activeInterestProfile===item.id?"bg-[#a78bfa] text-white":"bg-[#222934] text-[#c5cbd7]"}`}>{item.name}</button>)}</div><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">{categories.slice(1).map(topic=><div key={topic} className="flex items-center justify-between gap-2 rounded-xl bg-[#202631] p-2.5"><span className="text-[10px] font-bold">{topic}</span><div className="flex items-center gap-1"><button onClick={()=>setInterestScores(v=>({...v,[topic]:Math.max(0,(v[topic]??1)-1)}))} className="h-7 w-7 rounded-lg bg-[#343b49]">−</button><b className="w-5 text-center text-[10px]">{Math.round(interestScores[topic]??1)}</b><button onClick={()=>setInterestScores(v=>({...v,[topic]:Math.min(12,(v[topic]??1)+1)}))} className="h-7 w-7 rounded-lg bg-[#2b2442] text-[#d2c5ff]">＋</button></div></div>)}</div><button onClick={()=>{setMutedCategories({});setHiddenPosts({});setCreatorAffinity({});setInterestScores({Lifestyle:1,Créativité:1,Technologie:1,Gaming:1,Sport:1,Musique:1,Voyage:1});setAlgoPersonalization(true);setAlgoChronological(false);setFeedMode("Pour toi");notify("ALGO a été réinitialisé sur cet appareil.");}} className="mt-4 rounded-full border border-[#493d50] px-4 py-2 text-[10px] font-bold text-[#e2b6c4]">Réinitialiser ALGO</button></section>
          </>}

          {page === "Personnalisation" && <>
            <SectionTitle eyebrow="DEEP PERSONALIZATION" title="Mon univers SOCIALITY" subtitle={`Préférences liées au compte · ${appearanceSyncStatus === "synced" ? "synchronisées" : appearanceSyncStatus === "offline" ? "hors ligne — en attente" : appearanceSyncStatus === "conflict" ? "conflit rechargé" : "synchronisation en cours"}.`} action={<button onClick={()=>setModal("appearance")} className="rounded-full bg-[#a78bfa] px-4 py-2.5 text-[10px] font-extrabold text-white">Ouvrir le studio visuel</button>}/>
            <div className="grid gap-3 sm:grid-cols-2"><section className="rounded-[22px] border border-[#343b48] bg-[#171c26] p-4"><div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-black">Thème général</h2><p className="mt-1 text-[10px] text-[#9daabc]">SOCIALITY utilise un thème sombre unifié pour garder les mêmes contrastes sur chaque écran.</p></div><span className="sociality-dark-mode-pill"><Icon name="moon" size={14}/> Mode sombre</span></div><button onClick={()=>setModal("wallpaper-picker")} className="mt-2 w-full rounded-xl border border-[#343b48] bg-[#202631] p-3 text-xs font-bold">Changer le fond d'écran</button><button onClick={()=>setModal("wallpaper-picker")} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#62547e] bg-[#20202a] px-3 py-2.5 text-[10px] font-bold text-[#d7ccff]"><Icon name="image" size={15}/> Importer un JPG ou une photo de mon appareil</button><input value={themeNameDraft} onChange={e=>setThemeNameDraft(e.target.value)} maxLength={32} placeholder="Nom de ton thème" className="mt-3 w-full rounded-xl border border-[#343b48] bg-[#202631] px-3 py-2.5 text-xs text-white outline-none"/><button onClick={saveCurrentTheme} className="mt-2 w-full rounded-full bg-[#a78bfa] py-2.5 text-[10px] font-extrabold text-white">＋ Sauvegarder mon thème actuel</button></section><section className="relative overflow-hidden rounded-[22px] border border-white/15 bg-[linear-gradient(130deg,#18191c,#292a2e_54%,#121315)] p-4"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white"><Icon name="crown" size={19}/></span><div className="min-w-0 flex-1"><h2 className="text-sm font-black text-white">Sociality Premium</h2><p className="mt-1 text-[10px] text-white/55">Personnalisation et création avancées.</p></div></div><button onClick={()=>goTo("Sociality Premium")} className="mt-3 w-full rounded-full border border-white/20 bg-white/[.07] py-2.5 text-[10px] font-extrabold text-white hover:bg-white/[.12]">Voir les avantages</button><p className="mt-2 text-[9px] leading-4 text-white/40">Aucun paiement n'est proposé dans cette version locale.</p></section></div>
            <section className="mt-4 rounded-[22px] border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 text-[var(--ui-text)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-sm font-black">Arrière-plans par écran</h2><p className="mt-1 max-w-xl text-[10px] leading-5 text-[var(--ui-muted)]">Choisis un fond neutre distinct pour chaque espace. « Hérité du thème » reprend le fond global et son éventuel fond d’écran.</p></div>
                <label className="min-w-[170px] text-[10px] font-bold text-[var(--ui-muted)]">Écran à personnaliser
                  <select value={appearancePageSelection} onChange={(event)=>setAppearancePageSelection(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3 py-2.5 text-xs text-[var(--ui-text)]">{APPEARANCE_PAGE_OPTIONS.map((item)=><option key={item} value={item}>{item}</option>)}</select>
                </label>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PAGE_BACKGROUND_PRESETS.map((preset)=>{
                  const active = (pageBackgrounds[appearancePageSelection] || "default") === preset.id;
                  const previewColor = resolvedTheme === "dark" ? preset.dark : preset.light;
                  return <button key={preset.id} type="button" onClick={()=>setPageBackgrounds((current)=>({...current,[appearancePageSelection]:preset.id}))} aria-pressed={active} className={`rounded-xl border p-2 text-left transition ${active?"border-[var(--sociality-accent)] ring-1 ring-[var(--sociality-accent)]":"border-[var(--ui-border)]"}`}>
                    <span className="mb-2 block h-10 rounded-lg border" style={{background:previewColor,borderColor:resolvedTheme==="dark"?"#343b48":"#dfe2e7"}}/>
                    <b className="block text-[10px]">{preset.label}</b><small className="mt-0.5 block text-[8px] text-[var(--ui-muted)]">{preset.hint}</small>
                  </button>;
                })}
              </div>
              <p className="mt-3 text-[9px] leading-4 text-[var(--ui-muted)]">Ces choix sont intégrés aux préférences du compte SOCIALITY et synchronisés lors de la prochaine sauvegarde serveur.</p>
            </section>
            <section className="mt-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4"><div className="mb-3"><h2 className="text-sm font-black">Styles prêts à l'emploi</h2><p className="mt-1 text-[10px] text-[#9daabc]">Choisis une ambiance et adapte-la ensuite avec tes propres couleurs ou photos.</p></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[{name:"Obsidian",a:"#050505",b:"#24242a",tone:"dark",pattern:"orbits",led:"#d7e4ff"},{name:"Pearl",a:"#ffffff",b:"#dfe4ed",tone:"light",pattern:"dots",led:"#9aa9c3"},{name:"Lavender",a:"#211832",b:"#9b82d1",tone:"dark",pattern:"waves",led:"#c5a8ff"},{name:"Forest",a:"#0e201b",b:"#719985",tone:"dark",pattern:"grid",led:"#8de0b1"}].map(preset=><button key={preset.name} onClick={()=>applyThemePreset(preset)} className="overflow-hidden rounded-xl border border-white/10 bg-[#202631] text-left transition hover:-translate-y-0.5 hover:border-[#a78bfa]/70"><span className="block h-16" style={{background:`linear-gradient(135deg,${preset.a},${preset.b})`}}/><span className="block p-2.5"><b className="block text-[10px] text-white">{preset.name}</b><small className="text-[8px] text-[#9daabc]">{preset.tone === "dark" ? "Sombre" : "Clair"} · Style</small></span></button>)}</div></section>
            <section className="mt-4 rounded-[22px] border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4" aria-labelledby="sociality-display-settings"><div className="mb-3"><h2 id="sociality-display-settings" className="text-sm font-black">Réglages de l’interface</h2><p className="mt-1 text-[10px] text-[var(--ui-muted)]">Les réglages s’appliquent immédiatement. Statut serveur : {appearanceSyncStatus === "synced" ? "à jour" : appearanceSyncStatus === "offline" ? "en attente de connexion" : appearanceSyncStatus === "conflict" ? "version distante rechargée" : "synchronisation en cours"}.</p></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-[10px] font-bold">Densité<select value={uiDensity} onChange={e=>setUiDensity(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] p-3 text-xs"><option value="compact">Compacte</option><option value="comfortable">Confortable</option><option value="spacious">Aérée</option></select></label><label className="text-[10px] font-bold">Typographie<select value={fontStyle} onChange={e=>setFontStyle(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] p-3 text-xs"><option value="system">Système</option><option value="rounded">Arrondie</option><option value="editorial">Éditoriale</option></select></label><label className="text-[10px] font-bold">Transparence de la navigation · {navGlassOpacity}%<input type="range" min="30" max="90" step="5" value={navGlassOpacity} onChange={e=>setNavGlassOpacity(Number(e.target.value))} className="mt-2 w-full"/></label><label className="text-[10px] font-bold">Flou du verre · {navGlassBlur}px<input type="range" min="8" max="40" step="2" value={navGlassBlur} onChange={e=>setNavGlassBlur(Number(e.target.value))} className="mt-2 w-full"/></label><label className="text-[10px] font-bold">Arrondi des cartes · {cardRadius}px<input type="range" min="12" max="32" step="2" value={cardRadius} onChange={e=>setCardRadius(Number(e.target.value))} className="mt-2 w-full"/></label></div><p className="mt-3 text-[9px] text-[var(--ui-muted)]">La navigation reste flottante. SOCIALITY utilise actuellement le mode sombre sur ordinateur, tablette et mobile.</p></section>
            <section className="mt-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-black">Ma bibliothèque de thèmes</h2><p className="mt-1 text-[10px] text-[#9daabc]">Retrouve tes styles enregistrés, applique-les ou exporte leurs réglages. Les fonds synchronisés restent associés à ton compte ; les images de profil sont stockées séparément.</p></div><label className="cursor-pointer rounded-full border border-[#51456f] px-3 py-2 text-[9px] font-bold text-[#cbbaff]">Importer un thème JSON<input type="file" accept="application/json,.json" className="hidden" onChange={async e=>{const f=e.target.files?.[0];e.target.value="";if(!f)return;try{const data=JSON.parse(await f.text());if(!data || !["light","dark","auto"].includes(data.wallpaperTone) || !["city","minimal","night","blue-depth","golden-hour","design","custom",...Array.from({length:9},(_,index)=>`fond-${index+1}`)].includes(data.wallpaperStyle))throw new Error("Thème non reconnu");await applySavedTheme(data);}catch(err){notify(err.message||"Fichier thème invalide.");}}}/></label></div>{savedThemes.length? <div className="mt-3 grid gap-2 sm:grid-cols-2">{savedThemes.map(theme=><div key={theme.id} className="rounded-xl border border-[#343b48] bg-[#202631] p-3"><div className="flex items-center justify-between gap-2"><b className="text-xs">{theme.name}</b><span className="text-[9px] text-[#9daabc]">{theme.wallpaperTone} · {theme.wallpaperStyle}</span></div><div className="mt-3 flex gap-2"><button onClick={()=>applySavedTheme(theme)} className="rounded-full bg-[#a78bfa] px-3 py-2 text-[9px] font-bold text-white">Appliquer</button><button onClick={()=>{const nextName=window.prompt("Nouveau nom du thème",theme.name);if(!nextName?.trim())return;setSavedThemes(current=>current.map(item=>item.id===theme.id?{...item,name:nextName.trim().slice(0,32)}:item));}} className="rounded-full border border-[var(--ui-border)] px-3 py-2 text-[9px] font-bold">Renommer</button><button onClick={()=>{const copy={...theme,id:`theme-${Date.now()}`,name:`${theme.name} (copie)`,createdAt:Date.now()};setSavedThemes(current=>[copy,...current].slice(0,30));notify("Une copie du thème a été créée.");}} className="rounded-full border border-[var(--ui-border)] px-3 py-2 text-[9px] font-bold">Dupliquer</button><button onClick={()=>{const blob=new Blob([JSON.stringify(theme,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`${theme.name.toLowerCase().replace(/[^a-z0-9]+/g,"-")}.json`;a.click();URL.revokeObjectURL(url);}} className="rounded-full border border-[#4b5260] px-3 py-2 text-[9px] font-bold">Partager / Exporter</button><button onClick={()=>setSavedThemes(v=>v.filter(x=>x.id!==theme.id))} className="rounded-full border border-[#62414b] px-3 py-2 text-[9px] font-bold text-[#e7aebd]">Supprimer</button></div></div>)}</div>:<p className="mt-4 rounded-xl bg-[#202631] p-4 text-center text-[10px] text-[#9daabc]">Aucun thème enregistré pour le moment.</p>}</section>
          </>}

          {page === "F&T ID" && <>
            <SectionTitle eyebrow="F&T HOUSE · UNIVERSAL ACCOUNT" title="Ton compte F&T" subtitle="La même identité de base pour Sociality, Gamity, Music, Workspace, SHOFT et les futurs univers F&T."/>
            <section className="relative mb-4 overflow-hidden rounded-[26px] border border-white/15 bg-[radial-gradient(circle_at_88%_12%,rgba(255,255,255,.16),transparent_32%),linear-gradient(125deg,#09090a,#24242a_55%,#101012)] p-5 text-white sm:p-6"><div className="absolute -right-12 -top-14 h-48 w-48 rounded-full border border-white/10"/><div className="relative flex flex-wrap items-center gap-4"><Avatar person={profile} size="h-[68px] w-[68px]"/><div className="min-w-0 flex-1"><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/50">F&T ID · COMPTE CENTRAL</p><div className="mt-1 flex flex-wrap items-center gap-2"><h2 className="text-xl font-black text-white">{profile.name}</h2><IdentityBadgeList identity={profile} compact/></div><p className="mt-1 text-xs text-white/65">{profile.handle} · FT-{String(profile.handle||"member").replace(/[^a-z0-9]/gi,"").toUpperCase()}</p></div><span className="rounded-full border border-white/20 bg-white/[.07] px-3 py-2 text-[9px] font-extrabold text-white/80">{ftIdentity.verified?"Vérifié":"Identité à vérifier"}</span></div><div className="relative mt-5 border-t border-white/10 pt-4"><h3 className="text-sm font-extrabold text-white">La base de F&T House</h3><p className="mt-1 max-w-2xl text-[11px] leading-5 text-white/60">Ce compte est conçu pour devenir ton identité commune dans tout l'écosystème F&T. Tu gardes un seul F&T ID, puis chaque branche ouvre son propre profil spécialisé. Tes informations ne sont partagées qu'avec les autorisations que tu choisis.</p><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full border border-white/15 bg-white/[.05] px-3 py-1.5 text-[9px] text-white/75">Un compte central</span><span className="rounded-full border border-white/15 bg-white/[.05] px-3 py-1.5 text-[9px] text-white/75">Profils spécialisés</span><span className="rounded-full border border-white/15 bg-white/[.05] px-3 py-1.5 text-[9px] text-white/75">Permissions contrôlées</span></div></div></section>

            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5"><div className="mb-3"><h3 className="text-sm font-black">Informations de compte</h3><p className="mt-1 text-[10px] text-[#9daabc]">Les coordonnées de base de ton F&T ID.</p></div><div className="grid gap-3 sm:grid-cols-2"><label className="block text-[10px] font-bold text-[#aeb8c8]">Nom du compte<input readOnly value={profile.name} className="mt-1.5 w-full rounded-xl border border-[#343b48] bg-[#202631] px-3 py-3 text-xs text-white"/></label><label className="block text-[10px] font-bold text-[#aeb8c8]">Identifiant universel<input readOnly value={profile.handle} className="mt-1.5 w-full rounded-xl border border-[#343b48] bg-[#202631] px-3 py-3 text-xs text-white"/></label></div><div className="mt-4 rounded-xl border border-[#343b48] bg-[#202631] p-3"><div className="flex items-center justify-between gap-3"><div><b className="block text-xs text-white">Adresse e-mail de récupération</b><small className="mt-1 block text-[9px] text-[#9daabc]">Ajoute une adresse pour préparer la récupération du compte.</small></div><span className={`rounded-full px-2.5 py-1 text-[8px] font-black ${ftEmailStatus==="pending"?"bg-[#3b3321] text-[#f2d28c]":ftEmailStatus==="verified"?"bg-[#183c2c] text-[#9ee2b6]":"bg-[#303643] text-[#b7c1d0]"}`}>{ftEmailStatus==="pending"?"À vérifier":ftEmailStatus==="verified"?"Vérifiée":"Non ajoutée"}</span></div><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input type="email" autoComplete="email" value={ftEmailDraft} onChange={e=>setFtEmailDraft(e.target.value)} placeholder="adresse@exemple.com" className="min-w-0 flex-1 rounded-xl border border-[#343b48] bg-[#11151d] px-3 py-3 text-xs text-white outline-none placeholder:text-[#818b9b] focus:border-[#a78bfa]"/><button onClick={saveFtEmail} className="rounded-xl bg-[#a78bfa] px-4 py-3 text-[10px] font-extrabold text-white">Enregistrer l'adresse</button></div>{ftAccountEmail && <p className="mt-2 text-[9px] text-[#9daabc]">Adresse enregistrée localement : <b className="text-white">{ftAccountEmail}</b></p>}<p className="mt-2 text-[9px] leading-4 text-[#8793a5]">La sauvegarde locale ne vérifie pas la boîte e-mail et n'envoie aucun lien. La vérification doit être effectuée par le service central F&T ID.</p></div></section>

            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-black">Mot de passe et sécurité</h3><p className="mt-1 text-[10px] text-[#9daabc]">Protège le compte central utilisé par toutes les branches F&T.</p></div><span className="rounded-full border border-[#51456f] bg-[#2b2442] px-3 py-1.5 text-[8px] font-black text-[#d8cbff]">F&T ID SECURITY</span></div><div className="mt-3 flex items-start gap-3 rounded-xl border border-[#65552e]/70 bg-[#30291b]/50 p-3"><Icon name="shield" size={18} className="mt-0.5 shrink-0 text-[#e8c77c]"/><div><b className="block text-[11px] text-[#f2dfb5]">Modification sécurisée à connecter</b><p className="mt-1 text-[9px] leading-4 text-[#cfbf9d]">Cette bêta n'est reliée à aucun serveur d'authentification F&T. Ne saisis pas ton vrai mot de passe ici : le changement réel devra être vérifié par le service central et ne sera jamais stocké dans le navigateur.</p><button onClick={()=>setPasswordHelpOpen(v=>!v)} className="mt-2 rounded-full border border-[#8d7745]/60 px-3 py-1.5 text-[9px] font-bold text-[#f3d99d]">{passwordHelpOpen?"Masquer les détails":"Voir comment cela fonctionnera"}</button>{passwordHelpOpen&&<p className="mt-2 text-[9px] leading-4 text-[#cfbf9d]">Le futur parcours demandera l'authentification actuelle, enverra une demande protégée au service F&T ID, révoquera les anciennes sessions si nécessaire et confirmera la modification par e-mail. Aucune modification de mot de passe n'est réalisée dans cette version locale.</p>}</div></div></section>

            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5"><h3 className="text-sm font-black">Informations partagées</h3><p className="mt-1 text-[10px] text-[#9daabc]">Chaque branche ne reçoit que ce que tu autorises.</p><div className="mt-3 space-y-2">{[{key:"shareAvatar",label:"Partager mon avatar",desc:"Les univers peuvent utiliser ton avatar."},{key:"shareHandle",label:"Partager mon identifiant",desc:"Garder le même identifiant F&T dans les branches."},{key:"shareBio",label:"Partager ma biographie",desc:"Partager la biographie seulement si tu l'autorises."}].map(item=><label key={item.key} className="flex items-center justify-between gap-3 rounded-xl bg-[#202631] p-3"><span><b className="block text-xs">{item.label}</b><small className="text-[9px] text-[#9daabc]">{item.desc}</small></span><input type="checkbox" checked={!!ftIdentity[item.key]} onChange={e=>setFtIdentity(v=>({...v,[item.key]:e.target.checked}))} className="h-4 w-4 accent-violet-400"/></label>)}</div></section>

            <section className="ftid-product-associations rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-black">Applications de F&T House</h3><p className="mt-1 text-[10px] leading-5 text-[#9daabc]">Prépare les univers à associer à ton identité F&T. Chaque produit garde son profil et ses données spécialisés.</p></div><span className="rounded-full border border-white/10 bg-white/[.05] px-3 py-1.5 text-[8px] font-black uppercase tracking-[.12em] text-white/55">F&T ID · aperçu</span></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{[{key:"sociality",name:"SOCIALITY",desc:"Réseau social · identité actuelle",current:true},{key:"FTHouse",name:"F&T House",desc:"Maison mère · portail des produits"},{key:"SHOFT",name:"SHOFT",desc:"Commerce et boutiques"},{key:"ReveIA",name:"Rêve IA",desc:"Assistant et espace IA"},{key:"WAVE",name:"WAVE",desc:"Streaming et divertissement"},{key:"Gamity",name:"Gamity",desc:"Univers gaming"},{key:"Music",name:"Music",desc:"Musique et artistes"},{key:"Workspace",name:"Workspace",desc:"Espace professionnel"}].map((item)=>{const active=item.current||!!ftConnections[item.key];return <article key={item.key} className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 ${active?"border-[#7965ad] bg-[#2b2442]/55":"border-[#343b48] bg-[#202631]"}`}><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2b2442] text-[#cbbaff]"><Icon name={item.key==="FTHouse"?"crown":item.key==="SHOFT"?"shop":item.key==="WAVE"?"play":item.key==="ReveIA"?"spark":"grid"} size={18}/></span><span className="min-w-0 flex-1"><b className="block truncate text-xs">{item.name}</b><small className="block text-[9px] leading-4 text-[#9daabc]">{item.desc}</small><small className="mt-1 block text-[8px] font-bold text-[#cbbaff]">{item.current?"Actif dans SOCIALITY":active?"Préférence enregistrée":"Disponible à associer"}</small></span>{!item.current&&<button type="button" onClick={()=>setFtConnections((current)=>({...current,[item.key]:!current[item.key]}))} aria-pressed={!!ftConnections[item.key]} className={`shrink-0 rounded-full px-3 py-2 text-[8px] font-extrabold ${active?"bg-white text-[#1b1b20]":"border border-white/15 bg-white/[.05] text-white/75"}`}>{active?"Sélectionné":"Associer"}</button>}</article>})}</div><p className="mt-3 rounded-xl border border-amber-300/15 bg-amber-200/[.04] p-3 text-[9px] leading-5 text-amber-100/65">Les boutons enregistrent les préférences d'association dans SOCIALITY. La connexion unique réelle entre les produits nécessite le backend central F&T ID et la validation par chaque application ; aucune session externe n'est simulée ici.</p></section>
          </>}

          {page === "Social Control" && <>
            <SectionTitle eyebrow="PRESSURE-FREE SOCIAL" title="Social Control Center" subtitle="Choisis quand Sociality peut attirer ton attention et ce que tu souhaites afficher."/>
            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4"><div className="flex items-center justify-between gap-3"><span><b className="block text-sm">Mode concentration</b><small className="text-[10px] text-[#9daabc]">Masque les notifications et réduit les distractions.</small></span><button onClick={()=>setWellbeingSettings(v=>({...v,focusMode:!v.focusMode}))} className={`rounded-full px-4 py-2 text-[10px] font-extrabold ${wellbeingSettings.focusMode?"bg-[#a78bfa] text-white":"bg-[#343b49] text-[#c5cbd7]"}`}>{wellbeingSettings.focusMode?"Activé":"Désactivé"}</button></div></section>
            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4"><h2 className="text-sm font-black">Affichage et notifications</h2>{[{key:"hideLikeCounts",label:"Masquer les compteurs de likes"},{key:"hideViewCounts",label:"Masquer les compteurs de vues"},{key:"onlineStatus",label:"Afficher mon statut en ligne"},{key:"smartNotifications",label:"Regrouper les notifications intelligemment"},{key:"breakReminders",label:"Me rappeler de faire une pause"}].map(item=><div key={item.key} className="mt-3 flex items-center justify-between gap-3 border-b border-[#303743] pb-3 last:border-0"><span className="text-xs font-semibold">{item.label}</span><input type="checkbox" checked={!!wellbeingSettings[item.key]} onChange={e=>setWellbeingSettings(v=>({...v,[item.key]:e.target.checked}))} className="h-4 w-4 accent-violet-400"/></div>)}<label className="mt-4 block text-xs font-bold">Objectif de session · {wellbeingSettings.dailyLimitMinutes} min<input type="range" min="15" max="240" step="15" value={wellbeingSettings.dailyLimitMinutes} onChange={e=>setWellbeingSettings(v=>({...v,dailyLimitMinutes:Number(e.target.value)}))} className="mt-3 w-full accent-violet-400"/></label></section>
            <section className="rounded-[22px] border border-[#343b48] bg-[#171c26] p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-black">Temps sur cette session</h2><span className="text-xs font-bold text-[#cbbaff]">{Math.floor(sessionSeconds/3600)} h {Math.floor((sessionSeconds%3600)/60)} min</span></div><p className="mt-2 text-[10px] text-[#9daabc]">Mesure locale de l'onglet actuel. Elle repart à zéro lorsque tu actualises la page ; rien n'est envoyé à un serveur.</p><button onClick={()=>setSessionSeconds(0)} className="mt-3 rounded-full border border-[#424b5a] px-3 py-2 text-[9px] font-bold">Réinitialiser le compteur</button></section>
          </>}

          {page === "Bêta" && <>
            <SectionTitle eyebrow="SOCIALITY · EARLY ACCESS" title="SOCIALITY BETA" subtitle="Participe à la première phase de test. Tes retours permettent de corriger les problèmes avant l’ouverture plus large." action={<span className="rounded-full border border-white/15 bg-white/[.05] px-3 py-2 text-[9px] font-black text-white/70">VERSION BETA 1.0</span>}/>
            <section className="mb-4 overflow-hidden rounded-[26px] border border-white/10 bg-[radial-gradient(circle_at_85%_10%,rgba(167,139,250,.22),transparent_34%),linear-gradient(125deg,#0d1119,#20202b_55%,#101116)] p-5 text-white sm:p-7"><div className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.06] px-3 py-1.5 text-[9px] font-black uppercase tracking-[.18em]"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300"/> Accès anticipé</span><h2 className="mt-4 text-2xl font-black tracking-tight sm:text-3xl">Aide-nous à fiabiliser SOCIALITY.</h2><p className="mt-2 text-[11px] leading-6 text-white/60">Signale un bug, un problème vidéo ou une idée. Les retours sont enregistrés côté serveur et consultables par l’équipe d’administration.</p></div><button type="button" onClick={openSocialityInstall} className="flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[10px] font-black text-[#11131a] shadow-lg transition hover:bg-white/85"><span className="text-base">＋</span> Installer SOCIALITY</button></div></section>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,.8fr)]">
              <section className="rounded-[22px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-4 text-[var(--adaptive-ink)] sm:p-5"><div className="mb-4"><p className="text-[9px] font-black uppercase tracking-[.18em] text-[var(--adaptive-muted)]">COMMUNAUTÉ BÊTA</p><h2 className="mt-1 text-base font-black">Envoyer un retour</h2><p className="mt-1 text-[10px] text-[var(--adaptive-muted)]">Ne partage pas de mot de passe ni d’information privée dans ton message.</p></div>
                {serverAuthStatus !== 'authenticated' ? <div className="rounded-xl border border-dashed border-[var(--adaptive-border)] p-5 text-center"><p className="text-xs font-bold">Connexion requise</p><p className="mt-1 text-[10px] text-[var(--adaptive-muted)]">Connecte-toi pour associer ton signalement à ton compte.</p><a href="/connexion" className="mt-3 inline-flex rounded-full bg-[var(--ui-text)] px-4 py-2 text-[10px] font-black text-[var(--ui-bg)]">Se connecter</a></div> : <form onSubmit={submitBetaFeedback} className="space-y-3"><label className="block text-[10px] font-bold">Catégorie<select value={betaCategory} onChange={(event)=>setBetaCategory(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[var(--adaptive-border)] bg-[var(--adaptive-raised)] px-3 py-3 text-xs"><option value="bug">Bug général</option><option value="video">Vidéo / Réels</option><option value="connection">Connexion / compte</option><option value="display">Affichage / interface</option><option value="idea">Idée d’amélioration</option><option value="other">Autre</option></select></label><label className="block text-[10px] font-bold">Impact<select value={betaImpact} onChange={(event)=>setBetaImpact(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[var(--adaptive-border)] bg-[var(--adaptive-raised)] px-3 py-3 text-xs"><option value="normal">Normal</option><option value="blocking">Bloque une fonctionnalité importante</option></select></label><label className="block text-[10px] font-bold">Description<textarea value={betaMessage} onChange={(event)=>{setBetaMessage(event.target.value);setBetaSubmitted(false);}} minLength={10} maxLength={3000} rows={5} required placeholder="Décris ce qui s’est passé, les étapes pour reproduire le problème et le résultat attendu…" className="mt-1.5 w-full resize-y rounded-xl border border-[var(--adaptive-border)] bg-[var(--adaptive-raised)] px-3 py-3 text-xs leading-5 outline-none focus:ring-2 focus:ring-violet-300"/><span className="mt-1 block text-right text-[9px] text-[var(--adaptive-muted)]">{betaMessage.length}/3000</span></label><button type="submit" disabled={betaSubmitting||betaMessage.trim().length<10} className="w-full rounded-full bg-[var(--ui-text)] px-4 py-3 text-[10px] font-black text-[var(--ui-bg)] disabled:cursor-not-allowed disabled:opacity-40">{betaSubmitting?'Envoi…':'Envoyer mon retour'}</button>{betaSubmitted&&<p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-[10px] text-emerald-700">Ton retour a été enregistré. Merci de participer à la bêta !</p>}</form>}
              </section>
              <div className="space-y-4"><section className="rounded-[22px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-4 text-[var(--adaptive-ink)]"><h2 className="text-sm font-black">Nouveautés · BETA 1.0</h2><ul className="mt-3 space-y-2 text-[10px] leading-5 text-[var(--adaptive-muted)]"><li>• Flux Réels alimenté par l’API serveur avec pagination.</li><li>• Lecture progressive MP4 H.264/AAC pour les navigateurs PC après traitement vidéo.</li><li>• Contrôles natifs de lecture, volume et plein écran.</li><li>• Installation PWA plus facile à trouver depuis le menu et les paramètres.</li><li>• Signalement BETA relié à l’administration.</li></ul></section><section className="rounded-[22px] border border-amber-300/20 bg-amber-300/[.06] p-4 text-white"><h2 className="text-sm font-black">Limites et problèmes connus</h2><p className="mt-2 text-[10px] leading-5 text-white/65">Les tests réels sur Chrome, Edge, Firefox, Safari, Android, iOS et avec ton stockage Neon doivent encore être exécutés sur l’environnement déployé. Les vidéos déjà traitées avant V49 n’ont pas de MP4 de compatibilité tant qu’elles ne sont pas retraitées.</p></section><section className="rounded-[22px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-4 text-[var(--adaptive-ink)]"><h2 className="text-sm font-black">Installation selon l’appareil</h2><p className="mt-2 text-[10px] leading-5 text-[var(--adaptive-muted)]">Chrome / Edge : menu du navigateur puis « Installer SOCIALITY ». Sur iPhone/iPad : Safari → Partager → Sur l’écran d’accueil. Sur les autres navigateurs, le guide intégré indique les étapes possibles.</p><button type="button" onClick={openSocialityInstall} className="mt-3 w-full rounded-full border border-[var(--adaptive-border)] bg-[var(--adaptive-raised)] px-4 py-2.5 text-[10px] font-black">Ouvrir le guide d’installation</button></section></div>
            </div>
          </>}

          {page === "Sociality Premium" && <>
            <SectionTitle eyebrow="SOCIALITY · MEMBERSHIP" title="Sociality Premium" subtitle="Plus de liberté pour personnaliser, créer et développer ton univers." action={<span className="sociality-premium-page-badge rounded-full border border-white/20 bg-white/[.05] px-3 py-2 text-[9px] font-black text-white/70">APERÇU DU PROGRAMME</span>}/>
            <section className="sociality-premium-hero relative mb-5 overflow-hidden rounded-[26px] border border-white/15 bg-[radial-gradient(circle_at_78%_15%,rgba(255,255,255,.14),transparent_28%),linear-gradient(125deg,#0b0b0c,#242427_52%,#09090a)] p-5 sm:p-7"><div className="absolute -right-12 -top-16 h-52 w-52 rounded-full border border-white/10"/><div className="absolute -right-5 -top-9 h-40 w-40 rounded-full border border-white/10"/><div className="relative max-w-xl"><span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.06] px-3 py-1.5 text-[9px] font-black uppercase tracking-[.18em] text-white/70"><Icon name="crown" size={13}/> SOCIALITY PREMIUM</span><h2 className="mt-4 text-3xl font-black leading-tight tracking-[-1.2px] text-white sm:text-4xl">Ton univers.<br/><span className="text-white/55">Sans compromis.</span></h2><p className="mt-3 max-w-md text-xs leading-6 text-white/55">Une formule pensée pour celles et ceux qui veulent aller plus loin dans la personnalisation, la création et les outils professionnels.</p><div className="mt-5 flex flex-wrap items-center gap-3"><button onClick={()=>{void loadPremiumServerData();document.getElementById("sociality-premium-plans")?.scrollIntoView({behavior:"smooth",block:"start"});}} className="rounded-full bg-white px-5 py-3 text-[10px] font-black text-black transition hover:bg-white/85">Voir les formules serveur</button><span className="text-[9px] text-white/35">Lecture des tarifs réels · aucune souscription sans paiement sécurisé</span></div></div></section>
            <section className="mb-5">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/40">PREMIUM TOOLKIT</p><h3 className="mt-1 text-lg font-black text-white">14 outils pour aller plus loin</h3><p className="mt-1 text-[10px] leading-5 text-white/45">Des raccourcis vers les outils SOCIALITY, inspirés des usages créateurs, Stories et vidéos courtes des grandes plateformes — avec une identité propre à SOCIALITY.</p></div><span className="rounded-full border border-white/15 bg-white/[.04] px-3 py-1.5 text-[9px] font-bold text-white/55">Profil · Création · Communauté</span></div>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {[
                  {icon:"user",title:"Profil Signature",desc:"Mise en page, surfaces Glass ou Graphite, accent, bannière et cadrage du profil.",action:()=>{setProfilePreviewMode("desktop");setModal("profile-design");}},
                  {icon:"layers",title:"Theme Lab",desc:"Fonds par écran, thèmes sauvegardés, palettes et bibliothèque personnelle.",action:()=>goTo("Personnalisation")},
                  {icon:"chart",title:"Creator Insights",desc:"Vue des publications, réactions, commentaires et abonnés issus des données serveur.",action:()=>goTo("Creator Space")},
                  {icon:"videoCamera",title:"Video Studio Pro",desc:"Espace de montage, préparation des vidéos et outils de création disponibles.",action:()=>goTo("Studio vidéo")},
                  {icon:"play",title:"Reels Creator",desc:"Accès direct au flux vidéo court et aux outils de création de Réels.",action:()=>goTo("Réels")},
                  {icon:"spark",title:"ALGO Plus",desc:"Profils d'intérêts, intensité des recommandations et contrôle de ton fil.",action:()=>goTo("ALGO Control")},
                  {icon:"history",title:"Story Vault",desc:"Retrouve tes archives et organise tes Stories à la une depuis ton profil.",action:()=>{setProfileTabs("Stories à la une");goTo("Profil");}},
                  {icon:"users",title:"Close Friends",desc:"Gère ton cercle d'amis proches et les audiences adaptées à tes Stories.",action:()=>goTo("Paramètres")},
                  {icon:"message",title:"Inbox Plus",desc:"Retrouve demandes, conversations épinglées, archivées et options de messages temporaires.",action:()=>goTo("Messages")},
                  {icon:"bookmark",title:"Smart Collections",desc:"Organise les contenus que tu veux conserver et retrouver.",action:()=>goTo("Collections")},
                  {icon:"calendar",title:"Creator Events",desc:"Retrouve les événements et rendez-vous publiés sur SOCIALITY.",action:()=>goTo("Événements")},
                  {icon:"shield",title:"Privacy Center",desc:"Contrôle la confidentialité du profil et les règles d’accès à ton compte.",action:()=>goTo("Sécurité")},
                  {icon:"badge",title:"Creator Identity",desc:"Retrouve ton identité SOCIALITY, tes badges et les liens de ton profil.",action:()=>goTo("F&T ID")},
                  {icon:"download",title:"Exports créateur",desc:"Accède aux options d'export vidéo lorsque le créateur autorise le téléchargement.",action:()=>goTo("Creator Space")},
                ].map((item)=> <button key={item.title} type="button" onClick={item.action} className="sociality-premium-feature group flex min-h-[150px] flex-col rounded-[20px] border border-white/10 bg-white/[.035] p-4 text-left transition hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[.06]">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[.06] text-white transition group-hover:bg-white/[.1]"><Icon name={item.icon} size={19}/></span>
                  <b className="mt-3 text-sm font-extrabold text-white">{item.title}</b>
                  <span className="mt-1 flex-1 text-[10px] leading-5 text-white/50">{item.desc}</span>
                  <span className="mt-3 inline-flex items-center gap-1 text-[9px] font-extrabold text-white/75">Ouvrir l'outil <Icon name="arrow" size={12}/></span>
                </button>)}
              </div>
              <p className="mt-2 text-[9px] leading-4 text-white/35">Les raccourcis ouvrent les modules actuellement présents dans SOCIALITY. Les droits, quotas et fonctionnalités réellement Premium restent déterminés par le serveur ; aucune fonctionnalité payante n'est simulée côté navigateur.</p>
            </section>
            <section className="sociality-premium-table overflow-hidden rounded-[22px] border border-white/10 bg-[#121315]"><div className="border-b border-white/10 p-4 sm:p-5"><h3 className="text-base font-black text-white">Free et Premium, côte à côte</h3><p className="mt-1 text-[10px] text-white/45">Les fonctions fondamentales restent accessibles à tous.</p></div><div className="grid grid-cols-3 border-b border-white/10 bg-white/[.025] px-3 py-3 text-[9px] font-black uppercase tracking-wider text-white/45 sm:px-5"><span>Fonction</span><span className="text-center">Free</span><span className="text-center">Premium</span></div>{[{name:"Fil et contrôle ALGO",free:"Complet",premium:"Complet"},{name:"Messagerie et communautés",free:"Complet",premium:"Complet"},{name:"Sécurité et confidentialité",free:"Complet",premium:"Complet"},{name:"Thèmes et fonds",free:"Essentiels",premium:"Étendus"},{name:"Creator Studio",free:"Essentiel",premium:"Avancé"},{name:"Video Studio",free:"Montage essentiel",premium:"Outils avancés"},{name:"Statistiques créateur",free:"De base",premium:"Approfondies"},{name:"Outils IA",free:"Quota de base",premium:"Quota supérieur"}].map(row=><div key={row.name} className="grid grid-cols-3 items-center border-b border-white/[.06] px-3 py-3 last:border-0 sm:px-5"><span className="text-[10px] font-semibold text-white/75">{row.name}</span><span className="text-center text-[9px] text-white/45">{row.free}</span><span className="text-center text-[9px] font-bold text-white">{row.premium}</span></div>)}</section>
            <section id="sociality-premium-plans" className="mt-4 scroll-mt-24 rounded-[22px] border border-white/10 bg-[#121315] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h3 className="text-sm font-black text-white">Formules d’abonnement</h3><p className="mt-1 text-[10px] text-white/45">Les durées, tarifs et disponibilités sont lus directement depuis Neon. Aucun débit n'est possible tant qu'un prestataire de paiement n'est pas raccordé.</p></div>
                <button onClick={() => void loadPremiumServerData()} disabled={premiumServerLoading} className="rounded-full border border-white/15 px-3 py-2 text-[9px] font-bold text-white/70">{premiumServerLoading ? "Chargement…" : "Actualiser"}</button>
              </div>
              {premiumServerError && <div role="alert" className="mt-3 rounded-xl border border-rose-300/15 bg-rose-300/10 p-3 text-[10px] leading-5 text-rose-100"><b className="block">{premiumServerErrorCode === "PREMIUM_V51_MISSING" ? "Migration V51 manquante" : premiumServerErrorCode === "PREMIUM_V51_INCOMPLETE" ? "Schéma Premium incomplet" : "Catalogue Premium indisponible"}</b><span>{premiumServerErrorCode === "PREMIUM_V51_MISSING" ? "Les formules serveur seront visibles après application de la migration V51." : premiumServerError}</span>{premiumServerErrorCode.startsWith("PREMIUM_V51") && <small className="mt-2 block text-rose-100/70">Fichier à exécuter dans Neon SQL Editor : migrations/20261203_sociality_capabilities_v51.sql. Le guide V70 décrit également la vérification à effectuer après exécution.</small>}</div>}
              {premiumServerData?.migrationApplied === false && <p className="mt-3 rounded-xl border border-amber-300/15 bg-amber-300/[.06] p-3 text-[10px] text-amber-100">La table des formules répond, mais le registre ne confirme pas l'application complète de V51.</p>}
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {(premiumServerData?.plans || []).map((plan) => <article key={plan.key} className="rounded-xl border border-white/[.08] bg-white/[.03] p-3"><div className="flex items-center justify-between gap-2"><b className="text-xs text-white">{premiumDurationLabel(plan.durationDays)}</b><span className={`rounded-full px-2 py-1 text-[8px] font-bold ${plan.enabled ? "bg-emerald-300/10 text-emerald-100" : "bg-white/[.06] text-white/50"}`}>{plan.enabled ? "Activée côté serveur" : "En préparation"}</span></div><p className="mt-2 text-sm font-black text-white">{plan.priceMinor == null ? "Tarif non défini" : formatPremiumPrice(plan.priceMinor, plan.currency)}</p><p className="mt-1 text-[9px] text-white/40">{plan.enabled ? "Formule publiée par SOCIALITY." : "Durée enregistrée ; tarif et disponibilité à configurer."}</p><button disabled={!premiumServerData?.paymentConfigured || !plan.purchasable} onClick={() => notify("Le paiement Premium n'est pas raccordé. Aucun débit n'a été effectué.")} className="mt-3 w-full rounded-full bg-white/[.08] px-3 py-2 text-[9px] font-bold text-white/45 disabled:cursor-not-allowed disabled:opacity-60">{premiumServerData?.paymentConfigured && plan.purchasable ? "Continuer" : "Souscription indisponible"}</button></article>)}
                {!premiumServerData?.plans?.length && !premiumServerLoading && !premiumServerError && <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-white/40">Aucune formule n'a été publiée dans le catalogue serveur. Les prix ne sont pas inventés ni affichés depuis le navigateur.</p>}
                {premiumServerLoading && !premiumServerData && <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-white/45">Lecture du catalogue Premium sur le serveur…</p>}
              </div>
              <section id="sociality-premium-contact" className="mt-4 rounded-[22px] border border-white/10 bg-[linear-gradient(130deg,rgba(255,255,255,.07),rgba(255,255,255,.025))] p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[.06] text-white"><Icon name="crown" size={20}/></span>
                  <div className="min-w-0 flex-1"><p className="text-[9px] font-black uppercase tracking-[.18em] text-white/45">SOUSCRIPTION · INFORMATIONS</p><h3 className="mt-1 text-sm font-black text-white">Demander les modalités Premium</h3><p className="mt-1 text-[10px] leading-5 text-white/55">Envoie une demande à l’équipe SOCIALITY depuis le centre de retours connecté à ton compte.</p></div>
                  <button type="button" onClick={() => { setBetaCategory("idea"); setBetaImpact("normal"); setBetaMessage("Bonjour, je souhaite recevoir les informations officielles sur Sociality Premium : formules, tarifs, conditions et moyen de souscription sécurisé. Merci de me répondre via SOCIALITY."); goTo("Bêta"); }} className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-[10px] font-black text-[#151515] transition hover:bg-white/85"><Icon name="message" size={15}/> Demander les informations</button>
                </div>
                <p className="mt-3 text-[9px] leading-4 text-white/40">Cette demande ne déclenche aucun paiement et n’active pas automatiquement Premium. Le paiement reste indisponible tant qu’un prestataire officiel n’est pas raccordé et vérifié côté serveur. Aucun numéro personnel n’est publié dans l’application.</p>
              </section>
              <div className="mt-4 rounded-xl border border-white/[.08] bg-white/[.025] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-[10px] font-black text-white">Mon abonnement</b><span className="text-[8px] text-white/35">Source : Neon</span></div>
                {(() => { const active = (premiumServerData?.subscriptions || []).find((item) => item.status === "active" && (!item.expires_at || new Date(item.expires_at).getTime() > Date.now())); return active ? <p className="mt-2 text-[10px] text-emerald-100">Abonnement actif · {premiumDurationLabel(({"2-weeks":14,"1-month":30,"6-months":180,"1-year":365})[active.plan_key] || 0)} · échéance {formatSubscriptionDate(active.expires_at)}</p> : <p className="mt-2 text-[10px] text-white/50">Aucun abonnement Premium actif confirmé par le serveur.</p>; })()}
                {(premiumServerData?.subscriptions || []).length > 0 && <div className="mt-3 space-y-2">{premiumServerData.subscriptions.slice(0, 5).map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[.06] pt-2 text-[9px]"><span className="text-white/65">{premiumDurationLabel(({"2-weeks":14,"1-month":30,"6-months":180,"1-year":365})[item.plan_key] || 0)} · {formatSubscriptionDate(item.created_at)}</span><span className="text-white/45">{item.status} · fin {formatSubscriptionDate(item.expires_at)}</span></div>)}</div>}
              </div>
              <p className="mt-3 text-[9px] leading-4 text-white/40">Statut du paiement non vérifié. {premiumServerData?.paymentNotice || "Aucun prestataire de paiement n'est raccordé ; aucun débit ni activation Premium n'est simulé."}</p>
            </section>
            <div className="mt-4 grid gap-3 sm:grid-cols-2"><section className="sociality-premium-offer rounded-[20px] border border-white/10 bg-white/[.025] p-4"><p className="text-[9px] font-black uppercase tracking-[.16em] text-white/40">Ton offre actuelle</p><h3 className="mt-1 text-xl font-black text-white">{(() => { const active = (premiumServerData?.subscriptions || []).some((item) => item.status === "active" && (!item.expires_at || new Date(item.expires_at).getTime() > Date.now())); const role = String(profile.role || "").toLowerCase().replace(/[\s-]+/g,"_"); return String(profile.subscriptionTier || "").toLowerCase() === "premium" || active ? "Sociality Premium" : ["admin","super_admin","semi_admin"].includes(role) ? "Accès Premium · rôle F&T" : "Sociality Free"; })()}</h3><p className="mt-1 text-[10px] leading-5 text-white/45">Droits affichés selon l'état de ton compte serveur. Les rôles administrateur et semi-administrateur gardent leurs avantages selon leurs permissions.</p></section><section className="sociality-premium-offer rounded-[20px] border border-white/15 bg-[linear-gradient(130deg,rgba(255,255,255,.07),rgba(255,255,255,.02))] p-4"><p className="text-[9px] font-black uppercase tracking-[.16em] text-white/40">État du service</p><h3 className="mt-1 text-xl font-black text-white">{premiumServerData?.paymentConfigured ? "Paiement disponible" : "Paiement non raccordé"}</h3><p className="mt-1 text-[10px] leading-5 text-white/45">Les formules sont lues depuis Neon. Aucun prix n'est inventé et aucun achat n'est accepté sans vérification serveur par un prestataire de paiement.</p></section></div>
          </>}

          {page === "Publicité" && <>
            <SectionTitle eyebrow="SOCIALITY BUSINESS" title="Centre publicitaire" subtitle="Prépare tes campagnes et conserve-les en brouillon. La diffusion et la facturation ne sont pas activées." action={<span className="rounded-full border border-amber-300/20 bg-amber-300/[.06] px-3 py-2 text-[9px] font-black text-amber-100">MODE PRÉPARATION</span>}/>
            {serverAuthStatus !== "authenticated" ? <div className="rounded-2xl border border-dashed border-[var(--adaptive-border)] p-6 text-center text-xs">Connecte-toi pour créer et consulter tes campagnes.</div> : <div className="grid gap-4 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
              <form onSubmit={createAdCampaignDraft} className="space-y-3 rounded-[22px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-4 text-[var(--adaptive-ink)]"><h2 className="text-sm font-black">Nouvelle campagne · brouillon</h2><label className="block text-[10px] font-bold">Nom de campagne<input required minLength={3} maxLength={100} value={adCampaignDraft.name} onChange={(event)=>setAdCampaignDraft((current)=>({...current,name:event.target.value}))} className="mt-1.5 w-full rounded-xl border border-[var(--adaptive-border)] bg-transparent px-3 py-3 text-xs" placeholder="Ex. Présentation de ma marque"/></label><label className="block text-[10px] font-bold">Objectif<select value={adCampaignDraft.objective} onChange={(event)=>setAdCampaignDraft((current)=>({...current,objective:event.target.value}))} className="mt-1.5 w-full rounded-xl border border-[var(--adaptive-border)] bg-transparent px-3 py-3 text-xs"><option value="visibility">Visibilité</option><option value="profile">Promotion du profil</option><option value="content">Promotion d’un contenu</option><option value="traffic">Trafic</option></select></label><label className="block text-[10px] font-bold">Budget envisagé (XAF)<input type="number" min="0" max="100000000" step="1" value={adCampaignDraft.budgetMinor} onChange={(event)=>setAdCampaignDraft((current)=>({...current,budgetMinor:Number(event.target.value)}))} className="mt-1.5 w-full rounded-xl border border-[var(--adaptive-border)] bg-transparent px-3 py-3 text-xs"/></label><button disabled={adCampaignSaving || adCampaignDraft.name.trim().length<3} className="w-full rounded-full bg-[var(--ui-text)] py-3 text-[10px] font-black text-[var(--ui-bg)] disabled:opacity-50">{adCampaignSaving ? "Enregistrement…" : "Enregistrer le brouillon"}</button><p className="text-[9px] leading-4 text-[var(--adaptive-muted)]">Créer un brouillon ne dépense rien. Une campagne ne peut pas être diffusée depuis cette version.</p></form>
              <section className="rounded-[22px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-4 text-[var(--adaptive-ink)]"><div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-black">Mes campagnes</h2><p className="mt-1 text-[10px] text-[var(--adaptive-muted)]">Données réelles enregistrées côté serveur.</p></div><button onClick={()=>void loadAdCampaigns()} disabled={adCampaignLoading} className="rounded-full border border-[var(--adaptive-border)] px-3 py-2 text-[9px] font-bold">Actualiser</button></div>{adCampaignError && <p role="alert" className="mt-3 rounded-xl bg-rose-400/10 p-3 text-[10px] text-rose-700">{adCampaignError}</p>}<div className="mt-3 space-y-2">{adCampaigns.map((campaign)=><article key={campaign.id} className="rounded-xl border border-[var(--adaptive-border)] p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><b className="block truncate text-xs">{campaign.name}</b><p className="mt-1 text-[9px] text-[var(--adaptive-muted)]">{campaign.objective} · {Number(campaign.budget_minor||0).toLocaleString("fr-FR")} {campaign.currency || "XAF"}</p></div><span className="rounded-full bg-[var(--ui-raised)] px-2 py-1 text-[8px] font-bold">{campaign.status}</span></div>{campaign.status === "draft" && <button onClick={()=>void submitAdCampaignReview(campaign)} className="mt-3 rounded-full border border-[var(--adaptive-border)] px-3 py-2 text-[9px] font-bold">Soumettre pour examen</button>}</article>)}{!adCampaigns.length && !adCampaignLoading && <p className="rounded-xl border border-dashed border-[var(--adaptive-border)] p-6 text-center text-[10px] text-[var(--adaptive-muted)]">Aucune campagne enregistrée.</p>}</div><p className="mt-3 text-[9px] text-[var(--adaptive-muted)]">Diffusion : désactivée · Facturation : désactivée</p></section>
            </div>}
          </>}

          {page === "Administration" && <>
            <section className="sociality-admin-console mb-6 overflow-hidden rounded-[28px] border border-white/10 bg-[#0c1017] text-white shadow-[0_24px_70px_rgba(0,0,0,.28)]">
              <header className="sociality-admin-header flex flex-wrap items-center justify-between gap-4 border-b border-white/[.07] px-5 py-5 sm:px-7">
                <div className="flex min-w-0 items-center gap-3"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[.06]"><img src="/sociality-mark.png" alt="" className="h-7 w-7 object-contain"/></span><div className="min-w-0"><p className="text-[9px] font-black uppercase tracking-[.24em] text-white/40">SOCIALITY · CONTROL CENTER</p><h1 className="mt-1 truncate text-2xl font-black tracking-[-.045em] sm:text-[30px]">Administration</h1><p className="mt-1 text-[10px] text-white/45">Bonjour {profile.name || "Administrateur"} · rôle serveur : {String(adminOverview?.actor?.role || "administrateur").replaceAll("_", " ")}</p></div></div>
                <div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-emerald-300/20 bg-emerald-300/[.07] px-3 py-2 text-[9px] font-black text-emerald-200"><span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-300"/>ACCÈS AUTORISÉ</span><button onClick={()=>void loadAdminOverview()} disabled={adminOverviewLoading} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.06] px-3.5 py-2.5 text-[10px] font-extrabold text-white/80 transition hover:bg-white/[.1] disabled:opacity-50"><Icon name="refresh" size={14}/>{adminOverviewLoading?"Actualisation…":"Actualiser"}</button><button onClick={()=>{if(!adminOverview)return;const rows=[["Indicateur","Valeur"],...[ ["Membres",adminOverview.summary?.users], ["Membres actifs",adminOverview.summary?.activeUsers], ["Nouveaux membres 7j",adminOverview.summary?.newUsers7d], ["Publications",adminOverview.summary?.posts], ["Publications publiées",adminOverview.summary?.publishedPosts], ["Médias vidéo",adminOverview.summary?.videoMedia], ["Stories",adminOverview.summary?.stories], ["Réactions",adminOverview.summary?.reactions], ["Commentaires",adminOverview.summary?.comments], ["Abonnements",adminOverview.summary?.follows], ["Messages",adminOverview.summary?.messages] ]].map((row)=>row.map((value)=>`"${String(value??"—").replaceAll('"','""')}"`).join(","));const csv="\uFEFF"+rows.join("\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="sociality-admin-overview.csv";link.click();URL.revokeObjectURL(url);notify("Export CSV des statistiques téléchargé.");}} disabled={!adminOverview} className="hidden rounded-xl border border-white/10 bg-white/[.06] px-3.5 py-2.5 text-[10px] font-extrabold text-white/75 transition hover:bg-white/[.1] sm:inline-flex">Exporter CSV</button></div>
              </header>

              <div className="grid min-w-0 lg:grid-cols-[220px_minmax(0,1fr)]">
                <aside className="sociality-admin-sidebar border-b border-white/[.07] p-3 lg:border-b-0 lg:border-r lg:p-4">
                  <p className="px-3 pb-2 pt-1 text-[8px] font-black uppercase tracking-[.2em] text-white/30">Espace de gestion</p>
                  <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Navigation de l'administration">
                    {[{id:"overview",label:"Vue d'ensemble",icon:"grid"},{id:"members",label:"Membres",icon:"users"},{id:"content",label:"Publications",icon:"image"},{id:"video",label:"Centre vidéo",icon:"videoCamera"},{id:"moderation",label:"Modération",icon:"shield"},{id:"beta",label:"Bêta & retours",icon:"spark"},{id:"identities",label:"Identités & badges",icon:"badge"},{id:"audit",label:"Journal d'audit",icon:"history"},{id:"system",label:"Système",icon:"settings"}].map((item)=><button key={item.id} onClick={()=>{setAdminSection(item.id);if(item.id==="identities"&&!identityAdminUsers.length)void loadIdentityAdminUsers("");}} aria-current={adminSection===item.id?"page":undefined} className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-3 text-left text-[10px] font-bold transition lg:w-full ${adminSection===item.id?"bg-white text-[#11151d] shadow-lg":"text-white/55 hover:bg-white/[.06] hover:text-white"}`}><Icon name={item.icon} size={16}/><span>{item.label}</span>{item.id==="identities"&&<span className={`ml-auto hidden rounded-full px-2 py-0.5 text-[8px] lg:block ${adminSection===item.id?"bg-black/10 text-black/60":"bg-white/[.06] text-white/40"}`}>SIS</span>}</button>)}
                  </nav>
                  <div className="mt-5 hidden rounded-2xl border border-white/[.08] bg-white/[.035] p-3 lg:block"><p className="text-[8px] font-black uppercase tracking-[.16em] text-white/35">Protection</p><p className="mt-2 text-[10px] font-bold text-white/80">Permissions vérifiées côté serveur</p><p className="mt-1 text-[9px] leading-4 text-white/40">Les badges ne remplacent jamais les rôles d'administration.</p></div>
                </aside>

                <div className="min-w-0 p-4 sm:p-6">
                  {adminOverviewError && <div role="alert" className="mb-4 rounded-xl border border-rose-300/20 bg-rose-300/[.07] p-3 text-[10px] text-rose-100">{adminOverviewError} <button onClick={()=>void loadAdminOverview()} className="ml-2 font-black underline">Réessayer</button></div>}
                  {adminSection==="overview" && <>
                    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">Vue générale · données Neon</p><h2 className="mt-1 text-xl font-black tracking-tight">Aperçu de SOCIALITY</h2><p className="mt-1 text-[10px] text-white/45">Indicateurs enregistrés sur le serveur, pas des compteurs de démonstration.</p></div><span className="text-[9px] text-white/35">{adminOverview?.generatedAt ? `Mis à jour ${new Date(adminOverview.generatedAt).toLocaleString("fr-FR")}` : "Chargement des données…"}</span></div>
                    <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">{[
                      {key:"users",label:"Membres",hint:adminOverview?.summary?.activeUsers==null?"Total des comptes":`${Number(adminOverview.summary.activeUsers).toLocaleString("fr-FR")} actifs`,icon:"users"},
                      {key:"publishedPosts",label:"Publications",hint:adminOverview?.summary?.newPosts7d==null?"Publications publiées":`+${Number(adminOverview.summary.newPosts7d).toLocaleString("fr-FR")} sur 7 jours`,icon:"image"},
                      {key:"videoMedia",label:"Médias vidéo",hint:"Fichiers liés aux publications",icon:"play"},
                      {key:"reactions",label:"Réactions",hint:`${Number(adminOverview?.summary?.comments||0).toLocaleString("fr-FR")} commentaires`,icon:"heart"},
                    ].map((item)=><article key={item.key} className="sociality-admin-stat rounded-[20px] border border-white/[.08] bg-[#151a23] p-4"><div className="flex items-start justify-between gap-2"><span className="text-[9px] font-bold text-white/45">{item.label}</span><span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[.07] bg-white/[.045] text-white/75"><Icon name={item.icon} size={17}/></span></div><b className="mt-3 block text-[27px] font-black tracking-[-.05em]">{adminOverview?.summary?.[item.key]==null?"—":Number(adminOverview.summary[item.key]).toLocaleString("fr-FR")}</b><p className="mt-1 text-[9px] text-white/35">{item.hint}</p></article>)}</div>
                    <div className="mb-5 grid gap-4 2xl:grid-cols-[minmax(0,1.65fr)_minmax(260px,.85fr)]">
                      <section className="rounded-[22px] border border-white/[.08] bg-[#151a23] p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-black">Activité des 14 derniers jours</h3><p className="mt-1 text-[9px] text-white/40">Nouveaux comptes et publications créés par jour.</p></div><div className="flex flex-wrap gap-3 text-[8px] font-bold text-white/55"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#b7a1ff]"/>Membres</span><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#7ab5d6]"/>Publications</span></div></div>
                        <div className="sociality-admin-chart mt-4"><svg viewBox="0 0 700 190" preserveAspectRatio="none" role="img" aria-label="Graphique de l'activité serveur sur quatorze jours"><defs><linearGradient id="adminUsersFillV42" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#b7a1ff" stopOpacity=".25"/><stop offset="100%" stopColor="#b7a1ff" stopOpacity="0"/></linearGradient></defs>{[35,80,125,170].map((y)=><line key={y} x1="0" y1={y} x2="700" y2={y} stroke="rgba(255,255,255,.08)" strokeDasharray="4 7"/>)}{adminOverview?.daily?.length>0&&(()=>{const rows=adminOverview.daily;const mk=(key)=>{const vals=rows.map(row=>Number(row[key]||0));const max=Math.max(1,...vals);return vals.map((v,i)=>`${i===0?"M":"L"}${(i/(Math.max(1,vals.length-1)))*700},${170-(v/max)*140}`).join(" ");};const usersPath=mk("users");const postsPath=mk("posts");return <><path d={`${usersPath} L700,178 L0,178 Z`} fill="url(#adminUsersFillV42)"/><path d={usersPath} fill="none" stroke="#b7a1ff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d={postsPath} fill="none" stroke="#7ab5d6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></>;})()}</svg></div>
                        <div className="mt-2 flex justify-between text-[8px] text-white/30"><span>{adminOverview?.daily?.[0]?.day?new Date(`${adminOverview.daily[0].day}T12:00:00`).toLocaleDateString("fr-FR",{day:"2-digit",month:"short"}):"—"}</span><span>{adminOverview?.daily?.at(-1)?.day?new Date(`${adminOverview.daily.at(-1).day}T12:00:00`).toLocaleDateString("fr-FR",{day:"2-digit",month:"short"}):"Aujourd'hui"}</span></div>
                      </section>
                      <section className="rounded-[22px] border border-white/[.08] bg-[#151a23] p-4 sm:p-5"><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-black">État de la plateforme</h3><p className="mt-1 text-[9px] text-white/40">État remonté par le serveur.</p></div><span className="rounded-full bg-emerald-300/[.08] px-2.5 py-1 text-[8px] font-black text-emerald-200">LIVE</span></div>
                        <div className="mt-4 space-y-2.5">{[{label:"Neon PostgreSQL",ok:adminOverview?.system?.database?.connected,detail:adminOverview?.system?.database?.latencyMs!=null?`${adminOverview.system.database.latencyMs} ms · public`:"Connexion inconnue"},{label:"SOCIALITY Identity System",ok:adminOverview?.system?.sis?.ready,detail:adminOverview?.system?.sis?.ready?"Tables SIS présentes":"Schéma SIS incomplet"},{label:"Neon Object Storage",ok:adminOverview?.system?.objectStorage?.ready,detail:adminOverview?.system?.objectStorage?.ready?"Lecture / écriture confirmées":adminOverview?.system?.objectStorage?.configured?"Variables présentes · test requis":"Configuration incomplète"}].map((item)=><div key={item.label} className="flex items-center gap-3 rounded-xl border border-white/[.06] bg-black/10 px-3 py-3"><span className={`h-2 w-2 shrink-0 rounded-full ${item.ok?"bg-emerald-300":"bg-amber-300"}`}/><span className="min-w-0 flex-1"><b className="block text-[10px]">{item.label}</b><small className="mt-0.5 block truncate text-[8px] text-white/35">{item.detail}</small></span><span className={`text-[8px] font-black ${item.ok?"text-emerald-200":"text-amber-200"}`}>{item.ok?"OK":"À vérifier"}</span></div>)}</div><button onClick={()=>void loadAdminOverview({probeStorage:true})} disabled={adminOverviewLoading} className="mt-3 w-full rounded-xl border border-white/10 bg-white/[.05] px-3 py-2.5 text-[9px] font-extrabold text-white/70 hover:bg-white/[.09] disabled:opacity-50">{adminOverviewLoading?"Test en cours…":"Tester Neon Object Storage"}</button></section>
                    </div>
                    <div className="grid gap-4 2xl:grid-cols-2"><section className="rounded-[22px] border border-white/[.08] bg-[#151a23] p-4"><div className="mb-3 flex items-center justify-between"><div><h3 className="text-sm font-black">Derniers membres</h3><p className="mt-1 text-[9px] text-white/35">Comptes récemment créés.</p></div><button onClick={()=>setAdminSection("members")} className="text-[9px] font-black text-white/65 hover:text-white">Voir tout</button></div>{adminOverview?.recentUsers?.length?adminOverview.recentUsers.slice(0,5).map((user)=><div key={user.id} className="flex items-center gap-3 border-t border-white/[.06] py-2.5 first:border-0"><Avatar person={{name:user.displayName,avatar:user.avatarUrl}} size="h-9 w-9"/><span className="min-w-0 flex-1"><b className="block truncate text-[10px]">{user.displayName}</b><small className="block truncate text-[8px] text-white/35">@{user.username} · {user.accountType}</small></span><span className="text-right"><small className="block text-[8px] text-white/35">{user.createdAt?new Date(user.createdAt).toLocaleDateString("fr-FR"):"—"}</small><small className="block text-[8px] text-white/55">{user.status}</small></span></div>):<p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[9px] text-white/40">Aucun compte récent disponible.</p>}</section>
                      <section className="rounded-[22px] border border-white/[.08] bg-[#151a23] p-4"><div className="mb-3 flex items-center justify-between"><div><h3 className="text-sm font-black">Publications récentes</h3><p className="mt-1 text-[9px] text-white/35">Publications de la base serveur.</p></div><button onClick={()=>setAdminSection("content")} className="text-[9px] font-black text-white/65 hover:text-white">Voir tout</button></div>{adminOverview?.recentPosts?.length?adminOverview.recentPosts.slice(0,5).map((post)=><div key={post.id} className="flex items-center gap-3 border-t border-white/[.06] py-2.5 first:border-0"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[.05] text-white/65"><Icon name={post.videoCount?"play":"image"} size={16}/></span><span className="min-w-0 flex-1"><b className="block truncate text-[10px]">{post.content||"Publication média"}</b><small className="block truncate text-[8px] text-white/35">@{post.username} · {post.visibility} · {post.mediaCount} média(s)</small></span><small className="shrink-0 text-[8px] text-white/35">{post.createdAt?new Date(post.createdAt).toLocaleDateString("fr-FR"):"—"}</small></div>):<p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[9px] text-white/40">Aucune publication serveur disponible.</p>}</section></div>
                  </>}

                  {adminSection==="members" && <section><div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">SOCIAL GRAPH</p><h2 className="mt-1 text-xl font-black">Membres</h2><p className="mt-1 text-[10px] text-white/40">Comptes chargés depuis Neon. Les adresses privées ne sont jamais affichées.</p></div><button onClick={()=>{setAdminSection("identities");void loadIdentityAdminUsers(identityAdminQuery);}} className="rounded-xl bg-white px-4 py-2.5 text-[9px] font-black text-[#11151d]">Gérer les identités</button></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{[{key:"users",label:"Comptes"},{key:"activeUsers",label:"Comptes actifs"},{key:"newUsers7d",label:"Nouveaux · 7 jours"}].map((item)=><div key={item.key} className="rounded-xl border border-white/[.08] bg-[#151a23] p-3"><b className="text-xl">{adminOverview?.summary?.[item.key]==null?"—":Number(adminOverview.summary[item.key]).toLocaleString("fr-FR")}</b><p className="mt-1 text-[9px] text-white/40">{item.label}</p></div>)}</div><div className="mt-4 overflow-hidden rounded-2xl border border-white/[.08] bg-[#151a23]"><div className="grid grid-cols-[minmax(0,1fr)_100px_90px] gap-2 border-b border-white/[.07] px-4 py-3 text-[8px] font-black uppercase tracking-wider text-white/35"><span>Membre</span><span>Catégorie</span><span>Statut</span></div>{adminOverview?.recentUsers?.map((user)=><div key={user.id} className="grid grid-cols-[minmax(0,1fr)_100px_90px] items-center gap-2 border-b border-white/[.05] px-4 py-3 last:border-0"><span className="flex min-w-0 items-center gap-2.5"><Avatar person={{name:user.displayName,avatar:user.avatarUrl}} size="h-8 w-8"/><span className="min-w-0"><b className="block truncate text-[10px]">{user.displayName}</b><small className="block truncate text-[8px] text-white/35">@{user.username} · {user.role}</small></span></span><span className="truncate text-[9px] text-white/55">{user.accountType}</span><span className="text-[9px] text-white/55">{user.status}</span></div>)}</div><p className="mt-3 text-[9px] text-white/30">Affichage des 8 comptes les plus récents. Utilise Identités & badges pour rechercher un compte précis.</p></section>}

                  {adminSection==="content" && <section><div className="mb-5"><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">CONTENT OPERATIONS</p><h2 className="mt-1 text-xl font-black">Publications</h2><p className="mt-1 text-[10px] text-white/40">Suivi des publications réellement enregistrées. Pour retirer un contenu signalé ou traiter une vidéo, ouvre le Centre de modération : chaque intervention y est contrôlée et journalisée.</p></div><div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{[{key:"posts",label:"Publications"},{key:"publishedPosts",label:"Publiées"},{key:"videoMedia",label:"Médias vidéo"},{key:"stories",label:"Stories"}].map((item)=><div key={item.key} className="rounded-xl border border-white/[.08] bg-[#151a23] p-3"><b className="text-xl">{adminOverview?.summary?.[item.key]==null?"—":Number(adminOverview.summary[item.key]).toLocaleString("fr-FR")}</b><p className="mt-1 text-[9px] text-white/40">{item.label}</p></div>)}</div><div className="space-y-2">{adminOverview?.recentPosts?.map((post)=><article key={post.id} className="rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[.06]"><Icon name={post.videoCount?"play":"image"} size={18}/></span><div className="min-w-0 flex-1"><p className="text-[11px] font-bold">{post.content||"Publication média"}</p><p className="mt-1 text-[9px] text-white/40">@{post.username} · {post.postType} · {post.visibility} · {post.status}</p><p className="mt-1 text-[8px] text-white/30">{post.createdAt?new Date(post.createdAt).toLocaleString("fr-FR"):"Date inconnue"} · {post.mediaCount} média(s), dont {post.videoCount} vidéo(s)</p></div>{Number(post.videoCount||0)>0 && <button type="button" disabled={!!adminModerationActionBusy} onClick={()=>void runAdminModerationAction("remove_post",null,"",String(post.id))} className="shrink-0 rounded-full bg-rose-400/15 px-3 py-2 text-[9px] font-extrabold text-rose-200 disabled:opacity-40">Retirer la vidéo</button>}</div></article>)}{!adminOverview?.recentPosts?.length&&<p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[9px] text-white/40">Aucune publication à afficher.</p>}</div></section>}

                  {adminSection==="beta" && <section>
                    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">BETA OPERATIONS</p><h2 className="mt-1 text-xl font-black">Retours des bêta-testeurs</h2><p className="mt-1 text-[10px] text-white/40">Données enregistrées dans Neon. Chaque changement de statut est ajouté au journal d’audit administrateur.</p></div><button type="button" onClick={()=>void loadAdminBeta()} disabled={adminBetaLoading} className="rounded-xl border border-white/10 bg-white/[.06] px-3 py-2.5 text-[9px] font-bold disabled:opacity-50">{adminBetaLoading?'Actualisation…':'Actualiser'}</button></div>
                    {adminBetaError && <div role="alert" className="mb-4 rounded-xl border border-rose-300/20 bg-rose-300/[.07] p-3 text-[10px] text-rose-100">{adminBetaError} <button onClick={()=>void loadAdminBeta()} className="ml-2 underline">Réessayer</button></div>}
                    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{[{key:'feedback',label:'Retours reçus'},{key:'open',label:'À traiter'},{key:'blocking',label:'Bloquants ouverts'},{key:'resolved',label:'Résolus'},{key:'contributors',label:'Contributeurs'},{key:'activeAccounts',label:'Comptes actifs'},{key:'newAccounts7d',label:'Nouveaux comptes · 7 j'}].map((item)=><article key={item.key} className="rounded-2xl border border-white/[.08] bg-[#151a23] p-3"><b className="text-xl">{adminBetaData?.summary?.[item.key] == null ? '—' : Number(adminBetaData.summary[item.key]).toLocaleString('fr-FR')}</b><p className="mt-1 text-[9px] text-white/40">{item.label}</p></article>)}</div>
                    <section className="mb-4 rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><div className="mb-3"><h3 className="text-[10px] font-black">Répartition des retours</h3><p className="mt-1 text-[8px] text-white/35">Comptes réels enregistrés dans la base BETA.</p></div>{(()=>{const bars=[{key:"bug",label:"Bug"},{key:"video",label:"Vidéo / Réels"},{key:"connection",label:"Connexion"},{key:"display",label:"Affichage"},{key:"idea",label:"Idée"},{key:"other",label:"Autre"}];const max=Math.max(1,...bars.map((item)=>Number(adminBetaData?.summary?.[item.key]||0)));return <div className="space-y-2.5">{bars.map((item)=><div key={item.key} className="grid grid-cols-[90px_minmax(0,1fr)_30px] items-center gap-2"><span className="text-[8px] text-white/50">{item.label}</span><div className="h-2 overflow-hidden rounded-full bg-white/[.07]"><div className="h-full rounded-full bg-gradient-to-r from-violet-300 to-sky-200" style={{width:`${(Number(adminBetaData?.summary?.[item.key]||0)/max)*100}%`}}/></div><b className="text-right text-[8px] text-white/70">{Number(adminBetaData?.summary?.[item.key]||0)}</b></div>)}</div>})()}</section>
                    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{[{key:"videoJobs",label:"Jobs vidéo"},{key:"videoQueued",label:"En attente"},{key:"videoProcessing",label:"En traitement"},{key:"videoFailed",label:"Échecs vidéo"}].map((item)=><div key={item.key} className="rounded-xl border border-white/[.08] bg-[#151a23] p-3"><b className="text-lg">{adminBetaData?.summary?.[item.key] == null ? "—" : Number(adminBetaData.summary[item.key]).toLocaleString("fr-FR")}</b><p className="mt-1 text-[8px] text-white/40">{item.label}</p></div>)}</div>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] text-white/45">{adminBetaData?.feedback?.length || 0} retours récents affichés · maximum 100</p><select value={adminBetaFilter} onChange={(event)=>setAdminBetaFilter(event.target.value)} className="rounded-xl border border-white/10 bg-[#151a23] px-3 py-2 text-[9px] text-white"><option value="all">Tous les statuts</option><option value="new">Nouveaux</option><option value="in_progress">En cours</option><option value="resolved">Résolus</option><option value="closed">Clôturés</option></select></div>
                    <div className="space-y-2">{(adminBetaData?.feedback || []).filter((item)=>adminBetaFilter==='all'||item.status===adminBetaFilter).map((item)=><article key={item.id} className="rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><b className="text-[11px]">{item.displayName} · @{item.username}</b><span className={`rounded-full px-2 py-1 text-[8px] font-black ${item.impact==='blocking'?'bg-rose-400/15 text-rose-200':'bg-white/[.07] text-white/50'}`}>{item.impact==='blocking'?'BLOQUANT':'NORMAL'}</span><span className="rounded-full bg-white/[.07] px-2 py-1 text-[8px] text-white/55">{({bug:'Bug',video:'Vidéo',connection:'Connexion',display:'Affichage',idea:'Idée',other:'Autre'})[item.category] || item.category}</span></div><p className="mt-2 whitespace-pre-wrap break-words text-[10px] leading-5 text-white/75">{item.message}</p><p className="mt-2 text-[8px] text-white/30">{item.createdAt?new Date(item.createdAt).toLocaleString('fr-FR'):'Date inconnue'}{item.pagePath?` · ${item.pagePath}`:''} · ${item.appVersion}</p></div><label className="flex items-center gap-2 text-[8px] text-white/45">Statut<select value={item.status} disabled={adminBetaUpdating===item.id||!adminBetaData?.permissions?.canManage} onChange={(event)=>void updateAdminBetaStatus(item.id,event.target.value)} className="rounded-lg border border-white/10 bg-[#222934] px-2 py-2 text-[9px] text-white disabled:opacity-50"><option value="new">Nouveau</option><option value="in_progress">En cours</option><option value="resolved">Résolu</option><option value="closed">Clôturé</option></select></label></div></article>)}{!adminBetaLoading && !(adminBetaData?.feedback || []).length && <p className="rounded-2xl border border-dashed border-white/10 p-7 text-center text-[10px] text-white/40">Aucun retour BETA enregistré pour le moment.</p>}</div>
                  </section>}

                  {adminSection==="moderation" && <section className="sociality-moderation-centre">
                    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">TRUST & SAFETY · V69</p><h2 className="mt-1 text-xl font-black">Centre de modération</h2><p className="mt-1 text-[10px] text-white/45">Signalements, retrait de contenus et sanctions appliquées côté serveur.</p></div><button type="button" onClick={() => void loadAdminModeration()} disabled={adminModerationLoading} className="rounded-xl border border-white/10 bg-white/[.06] px-4 py-2.5 text-[9px] font-bold disabled:opacity-50">{adminModerationLoading ? "Actualisation…" : "Actualiser"}</button></div>
                    {adminModerationError && <p role="alert" className="mb-3 rounded-xl border border-rose-300/20 bg-rose-300/[.07] p-3 text-[10px] text-rose-100">{adminModerationError}</p>}
                    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{[{key:"total",label:"Signalements"},{key:"pending",label:"En attente"},{key:"reviewing",label:"En examen"},{key:"resolved",label:"Traités"}].map((item)=><div key={item.key} className="rounded-xl border border-white/[.08] bg-[#151a23] p-3"><b className="text-xl">{adminModerationData?.summary?.[item.key] == null ? "—" : Number(adminModerationData.summary[item.key]).toLocaleString("fr-FR")}</b><p className="mt-1 text-[8px] text-white/40">{item.label}</p></div>)}</div>
                    <div className="space-y-3">{(adminModerationData?.reports || []).map((item)=><article key={item.id} className="rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><b className="text-[11px]">{item.targetName || "Contenu signalé"}</b><span className="rounded-full bg-white/[.07] px-2 py-1 text-[8px] font-bold text-white/55">{({account:"Compte",post:"Publication",video:"Vidéo",reel:"Réel",comment:"Commentaire"})[item.targetType] || item.targetType}</span><span className={`rounded-full px-2 py-1 text-[8px] font-black ${item.status === "pending" ? "bg-amber-300/10 text-amber-200" : item.status === "reviewing" ? "bg-sky-300/10 text-sky-200" : "bg-white/[.07] text-white/45"}`}>{({pending:"En attente",reviewing:"En examen",resolved:"Traité",dismissed:"Écarté"})[item.status] || item.status}</span></div><p className="mt-1 text-[9px] text-white/45">Signalé par {item.reporterName} {item.reporterUsername ? `(@${item.reporterUsername})` : ""} · {item.createdAt ? new Date(item.createdAt).toLocaleString("fr-FR") : "date inconnue"}</p><p className="mt-2 text-[9px] font-bold text-[#c9b8ff]">Motif : {item.reason}</p>{item.excerpt && <p className="mt-2 break-words rounded-xl bg-black/20 p-2.5 text-[10px] leading-5 text-white/65">{item.excerpt}</p>}{item.details && <p className="mt-2 whitespace-pre-wrap break-words text-[10px] leading-5 text-white/55">Détails : {item.details}</p>}</div></div>
                      {item.status === "pending" || item.status === "reviewing" ? <div className="mt-3 flex flex-wrap gap-2 border-t border-white/[.07] pt-3"><button type="button" disabled={!!adminModerationActionBusy} onClick={() => void runAdminModerationAction("resolve_report", item)} className="rounded-full border border-white/15 px-3 py-2 text-[9px] font-bold text-white/75 disabled:opacity-40">Marquer traité</button>{["post","video","reel","comment"].includes(item.targetType) && <button type="button" disabled={!!adminModerationActionBusy} onClick={() => void runAdminModerationAction("remove_content", item)} className="rounded-full bg-rose-400/15 px-3 py-2 text-[9px] font-extrabold text-rose-200 disabled:opacity-40">Retirer le contenu</button>}{adminModerationData?.permissions?.canSanction && item.targetOwnerId && item.targetOwnerId !== serverUserId && <><button type="button" disabled={!!adminModerationActionBusy} onClick={() => void runAdminModerationAction("suspend_user", item, item.targetOwnerId)} className="rounded-full bg-amber-300/10 px-3 py-2 text-[9px] font-bold text-amber-200 disabled:opacity-40">Suspendre l'auteur</button><button type="button" disabled={!!adminModerationActionBusy} onClick={() => void runAdminModerationAction("ban_user", item, item.targetOwnerId)} className="rounded-full bg-rose-400/15 px-3 py-2 text-[9px] font-bold text-rose-200 disabled:opacity-40">Bannir l'auteur</button></> }<button type="button" disabled={!!adminModerationActionBusy} onClick={() => void runAdminModerationAction("dismiss_report", item)} className="rounded-full border border-white/10 px-3 py-2 text-[9px] text-white/45 disabled:opacity-40">Écarter</button></div> : null}
                    </article>)}{!adminModerationLoading && !(adminModerationData?.reports || []).length && <p className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-[10px] text-white/40">Aucun signalement enregistré.</p>}</div>
                    <div className="mt-6"><h3 className="mb-3 text-sm font-black">Historique des sanctions</h3><div className="space-y-2">{(adminModerationData?.sanctions || []).map((item)=><article key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[.08] bg-[#151a23] p-3"><span className="min-w-0 flex-1"><b className="block text-[10px]">{item.displayName || item.username || "Compte"} {item.username ? `· @${item.username}` : ""}</b><small className="mt-1 block text-[9px] text-white/45">{item.action === "ban" ? "Banni" : item.action === "suspend" ? "Suspendu" : item.action} · {item.reason} · {item.createdAt ? new Date(item.createdAt).toLocaleDateString("fr-FR") : "—"}{item.expiresAt ? ` · fin ${new Date(item.expiresAt).toLocaleString("fr-FR")}` : ""}</small></span>{!item.revokedAt && adminModerationData?.permissions?.canSanction && item.userId !== serverUserId && <button type="button" disabled={!!adminModerationActionBusy} onClick={() => void runAdminModerationAction("restore_user", null, item.userId)} className="rounded-full border border-emerald-300/20 bg-emerald-300/[.07] px-3 py-2 text-[9px] font-bold text-emerald-200 disabled:opacity-40">Réactiver</button>}{item.revokedAt && <span className="text-[8px] text-white/30">Levée</span>}</article>)}{!adminModerationLoading && !(adminModerationData?.sanctions || []).length && <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[9px] text-white/35">Aucune sanction enregistrée.</p>}</div></div>
                    <p className="mt-4 text-[8px] leading-4 text-white/30">Les suppressions sont des retraits logiques dans la base : elles masquent le contenu des flux, sans effacer immédiatement l'objet média stocké. Les actions sensibles sont journalisées. Les semi-administrateurs peuvent examiner et retirer des contenus, mais ne peuvent pas suspendre ni bannir.</p>
                  </section>}

                  {adminSection==="identities" && <>
                    <div className="mb-5"><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">SIS · SOCIALITY IDENTITY SYSTEM</p><h2 className="mt-1 text-xl font-black">Centre des identités</h2><p className="mt-1 text-[10px] font-bold text-white/65">Identités & badges</p><p className="mt-1 text-[10px] text-white/40">Catégorie, abonnement, vérification et distinctions publiques. Les permissions techniques restent séparées.</p></div>
                    <section className="sis-admin-panel rounded-[22px] border border-white/10 bg-[linear-gradient(135deg,#141a24,#202532_58%,#111319)] p-4 sm:p-5">
                      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event)=>{event.preventDefault();void loadIdentityAdminUsers(identityAdminQuery);}}><input value={identityAdminQuery} onChange={(event)=>setIdentityAdminQuery(event.target.value)} placeholder="Rechercher un pseudo ou un nom…" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3.5 py-3 text-xs text-white outline-none placeholder:text-white/35 focus:border-white/30"/><button type="submit" disabled={identityAdminLoading} className="rounded-xl border border-white/15 bg-white/[.09] px-4 py-3 text-[10px] font-extrabold text-white disabled:opacity-50">{identityAdminLoading?"Recherche…":"Rechercher"}</button></form>
                      {identityAdminUsers.length>0&&<div className="mt-3 grid gap-2 sm:grid-cols-2">{identityAdminUsers.map((user)=><button type="button" key={user.id} onClick={()=>selectIdentityAdminUser(user)} className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition ${identityAdminSelected?.id===user.id?"border-white/50 bg-white/[.12]":"border-white/10 bg-white/[.035] hover:bg-white/[.07]"}`}><Avatar person={{name:user.displayName,avatar:user.avatarUrl}} size="h-9 w-9"/><span className="min-w-0 flex-1"><b className="block truncate text-xs">{user.displayName}</b><small className="block truncate text-[9px] text-white/45">@{user.username}</small></span><IdentityBadgeList identity={user} compact/></button>)}</div>}
                      {!identityAdminLoading&&identityAdminUsers.length===0&&identityAdminQuery.trim().length>=2&&<p className="mt-3 rounded-xl border border-dashed border-white/15 p-3 text-center text-[10px] text-white/45">Aucun compte trouvé pour cette recherche.</p>}
                      {identityAdminSelected&&<div className="mt-4 rounded-[20px] border border-white/10 bg-black/20 p-3.5 sm:p-4"><div className="mb-4 flex flex-wrap items-center gap-2"><div className="min-w-0 flex-1"><p className="text-[8px] font-black uppercase tracking-[.16em] text-white/40">Compte sélectionné</p><h3 className="mt-1 text-sm font-black">{identityAdminSelected.displayName} · @{identityAdminSelected.username}</h3></div><IdentityBadgeList identity={identityAdminSelected} compact={false}/></div>
                        <div className="grid gap-3 sm:grid-cols-3"><label className="text-[9px] font-bold text-white/55">Catégorie de compte<select value={identityAdminDraft.accountType} onChange={(event)=>setIdentityAdminDraft((current)=>({...current,accountType:event.target.value}))} disabled={!identityAdminPermissions.canManage} className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#1d2430] px-3 py-2.5 text-xs text-white">{ACCOUNT_TYPES.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="text-[9px] font-bold text-white/55">Abonnement / offre<select value={identityAdminDraft.subscriptionTier} onChange={(event)=>setIdentityAdminDraft((current)=>({...current,subscriptionTier:event.target.value}))} disabled={!identityAdminPermissions.canManage} className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#1d2430] px-3 py-2.5 text-xs text-white">{SUBSCRIPTION_TIERS.map((item)=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="text-[9px] font-bold text-white/55">Vérification<select value={identityAdminDraft.verificationStatus} onChange={(event)=>setIdentityAdminDraft((current)=>({...current,verificationStatus:event.target.value}))} disabled={!identityAdminPermissions.canManage} className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#1d2430] px-3 py-2.5 text-xs text-white"><option value="none">Non vérifié</option><option value="verified">Vérifié</option></select></label></div>
                        <div className="mt-4"><p className="mb-2 text-[9px] font-black uppercase tracking-[.15em] text-white/50">Distinctions et programmes</p><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{IDENTITY_BADGES.filter((badge)=>badge.key!=="verified").map((badge)=><label key={badge.key} className={`flex items-start gap-2.5 rounded-xl border p-2.5 ${identityAdminDraft.badges.includes(badge.key)?"border-white/35 bg-white/[.09]":"border-white/10 bg-white/[.025]"}`}><input type="checkbox" checked={identityAdminDraft.badges.includes(badge.key)} disabled={!identityAdminPermissions.canManage||(badge.restricted&&!identityAdminPermissions.canGrantReserved)} onChange={(event)=>setIdentityAdminDraft((current)=>({...current,badges:event.target.checked?[...current.badges,badge.key]:current.badges.filter((key)=>key!==badge.key)}))} className="mt-0.5 accent-white"/><span className="min-w-0 flex-1"><span className="flex items-center gap-2"><IdentityBadgeList identity={{identityBadges:[badge.key]}} compact/><b className="text-[10px] text-white">{badge.label}</b></span><small className="mt-1 block text-[8px] leading-4 text-white/40">{badge.description}{badge.restricted&&!identityAdminPermissions.canGrantReserved?" · Réservé au super-administrateur":""}</small></span></label>)}</div></div>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3"><p className="max-w-lg text-[8px] leading-4 text-white/40">Le rôle technique ({identityAdminSelected.role}) ne peut pas être modifié ici. Les droits d'administration restent gérés côté serveur.</p><button type="button" onClick={()=>void saveIdentityAdminUser()} disabled={!identityAdminPermissions.canManage||identityAdminSaving} className="rounded-xl bg-white px-4 py-2.5 text-[10px] font-black text-[#10131a] disabled:cursor-not-allowed disabled:opacity-40">{identityAdminSaving?"Enregistrement…":"Enregistrer l'identité"}</button></div>
                      </div>}
                      {!identityAdminPermissions.canManage&&<p className="mt-3 rounded-xl border border-amber-300/20 bg-amber-200/5 p-3 text-[9px] text-amber-100/70">Accès lecture seule : seuls les rôles autorisés peuvent modifier les identités.</p>}
                    </section>
                  </>}

                  {adminSection==="audit" && <section><div className="mb-5"><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">SECURITY & TRACEABILITY</p><h2 className="mt-1 text-xl font-black">Journal d'audit SIS</h2><p className="mt-1 text-[10px] text-white/40">Historique des changements de catégories, abonnements et distinctions, écrit côté serveur.</p></div><div className="space-y-2">{adminOverview?.identityAudit?.map((entry)=><article key={entry.id} className="flex items-start gap-3 rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[.06]"><Icon name="history" size={16}/></span><div className="min-w-0 flex-1"><b className="block text-[10px]">{entry.action==="badge_granted"?"Distinction attribuée":entry.action==="badge_revoked"?"Distinction retirée":entry.action==="bootstrap_owner"?"Initialisation du fondateur":"Identité mise à jour"}</b><p className="mt-1 text-[9px] text-white/55">Par @{entry.actorUsername} · sur @{entry.targetUsername}</p><small className="mt-1 block text-[8px] text-white/30">{entry.createdAt?new Date(entry.createdAt).toLocaleString("fr-FR"):"Date inconnue"}</small></div><span className="rounded-full bg-white/[.05] px-2 py-1 text-[8px] font-bold text-white/45">AUDIT</span></article>)}{!adminOverview?.identityAudit?.length&&<p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-[9px] text-white/40">Aucune entrée d'audit disponible.</p>}</div></section>}

                  {adminSection==="system" && <section><div className="mb-5"><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">INFRASTRUCTURE</p><h2 className="mt-1 text-xl font-black">État du système</h2><p className="mt-1 text-[10px] text-white/40">Contrôles de connectivité et présence des tables requises.</p></div><div className="grid gap-3 sm:grid-cols-2">{[{title:"Neon PostgreSQL",ok:adminOverview?.system?.database?.connected,detail:`Schéma ${adminOverview?.system?.database?.schema||"—"} · ${adminOverview?.system?.database?.latencyMs??"—"} ms`},{title:"SOCIALITY Identity System",ok:adminOverview?.system?.sis?.ready,detail:`Badges : ${adminOverview?.system?.sis?.badgesTable?"présent":"absent"} · Audit : ${adminOverview?.system?.sis?.auditTable?"présent":"absent"}`},{title:"Neon Object Storage",ok:adminOverview?.system?.objectStorage?.ready,detail:adminOverview?.system?.objectStorage?.ready?"Écriture, lecture et suppression testées":adminOverview?.system?.objectStorage?.note|| (adminOverview?.system?.objectStorage?.configured?"Configuration présente":"Variables serveur manquantes")},{title:"API Vercel",ok:adminOverview?.ok,detail:"API de statistiques protégée par le rôle serveur"}].map((item)=><article key={item.title} className="rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><div className="flex items-center justify-between gap-2"><b className="text-[11px]">{item.title}</b><span className={`rounded-full px-2.5 py-1 text-[8px] font-black ${item.ok?"bg-emerald-300/10 text-emerald-200":"bg-amber-300/10 text-amber-200"}`}>{item.ok?"OPÉRATIONNEL":"À VÉRIFIER"}</span></div><p className="mt-2 text-[9px] leading-5 text-white/45">{item.detail}</p></article>)}</div><div className="mt-4 rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><h3 className="text-[11px] font-black">Tables suivies</h3><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(adminOverview?.system?.availableTables||{}).map(([name,ready])=><div key={name} className="flex min-w-0 items-center gap-2 rounded-lg bg-black/10 px-2.5 py-2"><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ready?"bg-emerald-300":"bg-amber-300"}`}/><span className="truncate text-[8px] text-white/55">{name.replace("sociality_","")}</span></div>)}</div></div><button onClick={()=>void loadAdminOverview({probeStorage:true})} disabled={adminOverviewLoading} className="mt-4 rounded-xl bg-white px-4 py-3 text-[9px] font-black text-[#11151d] disabled:opacity-50">{adminOverviewLoading?"Vérification…":"Relancer les vérifications Neon"}</button></section>}
                  {adminSection==="video" && <section>
                    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/35">ALGO VIDEO ENGINE · V48</p><h2 className="mt-1 text-xl font-black">Video Control Center</h2><p className="mt-1 text-[10px] text-white/45">File de traitement persistante, diffusion HLS et commandes contrôlées côté serveur.</p></div><button onClick={()=>void loadAdminVideo()} disabled={adminVideoLoading} className="rounded-xl border border-white/10 bg-white/[.06] px-3 py-2 text-[9px] font-black text-white">{adminVideoLoading?"Actualisation…":"Actualiser les métriques"}</button></div>
                    {adminVideoError && <div role="alert" className="mb-4 rounded-xl border border-rose-300/20 bg-rose-300/[.07] p-3 text-[10px] text-rose-100">{adminVideoError} <button onClick={()=>void loadAdminVideo()} className="ml-2 font-black underline">Réessayer</button></div>}
                    {adminVideoData?.permissions?.canManageJobs && <article className="mb-4 flex flex-col gap-3 rounded-2xl border border-white/[.08] bg-[#151a23] p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><h3 className="text-[11px] font-black">Optimisation des anciennes vidéos</h3><p className="mt-1 text-[8px] leading-4 text-white/45">Ajoute jusqu’à 10 vidéos originales non encore traitées à la file. Les fichiers originaux restent conservés.</p></div><button type="button" onClick={()=>void runAdminVideoAction("enqueue_pending")} disabled={!!adminVideoActionBusy} className="shrink-0 rounded-xl bg-white px-4 py-3 text-[9px] font-black text-[#11151d] disabled:opacity-40">{adminVideoActionBusy.startsWith("enqueue_pending:")?"Mise en file…":"Optimiser 10 anciennes vidéos"}</button></article>}
                    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{[{key:"total",label:"Traitements"},{key:"queued",label:"En attente"},{key:"processing",label:"En cours"},{key:"completed",label:"Terminés"},{key:"failed",label:"Échecs"},{key:"cancelled",label:"Annulés"},{key:"average_seconds",label:"Durée moyenne · s"},{key:"output_bytes",label:"Octets générés"}].map((item)=><article key={item.key} className="rounded-xl border border-white/[.08] bg-[#151a23] p-3"><b className="block text-lg font-black">{adminVideoData?.metrics?.[item.key]==null?"—":Number(adminVideoData.metrics[item.key]).toLocaleString("fr-FR")}</b><small className="mt-1 block text-[8px] text-white/40">{item.label}</small></article>)}</div>
                    <div className="mb-4 grid gap-3 sm:grid-cols-2"><article className="rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><h3 className="text-[11px] font-black">Workers de transcodage</h3><div className="mt-3 space-y-2">{adminVideoData?.workers?.map(worker=><div key={worker.worker_id} className="flex items-center justify-between gap-2 rounded-xl bg-black/15 p-2.5"><span className="min-w-0"><b className="block truncate text-[9px]">{worker.worker_id}</b><small className="text-[8px] text-white/40">{worker.current_job_id?`Job ${worker.current_job_id}`:"Au repos"} · {worker.version}</small></span><span className={`rounded-full px-2 py-1 text-[8px] font-black ${worker.online?"bg-emerald-300/10 text-emerald-200":"bg-amber-300/10 text-amber-200"}`}>{worker.online?worker.status:"HORS LIGNE"}</span></div>)}{!adminVideoData?.workers?.length&&<p className="text-[9px] text-white/40">Aucun worker enregistré. Installe et démarre le processus scripts/sociality-video-worker.mjs pour traiter la file.</p>}</div></article>
                    <article className="rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><h3 className="text-[11px] font-black">Stockage média</h3><div className="mt-3 grid grid-cols-2 gap-2"><div className="rounded-xl bg-black/15 p-3"><b className="text-sm">{(Number(adminVideoData?.storage?.original_bytes||0)/1048576).toFixed(1)} Mo</b><small className="mt-1 block text-[8px] text-white/40">Originaux conservés</small></div><div className="rounded-xl bg-black/15 p-3"><b className="text-sm">{(Number(adminVideoData?.storage?.derived_bytes||0)/1048576).toFixed(1)} Mo</b><small className="mt-1 block text-[8px] text-white/40">Playlists dérivées suivies</small></div></div><p className="mt-3 text-[8px] leading-4 text-white/35">Le calcul des dérivés est basé sur les playlists enregistrées. Les segments HLS restent dans le stockage objet et ne sont jamais confondus avec les originaux.</p></article></div>
                    {adminVideoData?.permissions?.canManageSettings && <article className="mb-4 rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><div className="mb-3"><h3 className="text-[11px] font-black">Configuration du moteur</h3><p className="mt-1 text-[8px] text-white/40">Réservée au super-administrateur. Les changements sont journalisés.</p></div><div className="grid gap-3 sm:grid-cols-2"><label className="flex items-center justify-between gap-2 text-[9px] text-white/70">Moteur actif<input type="checkbox" checked={adminVideoSettingsDraft.enabled} onChange={e=>setAdminVideoSettingsDraft(v=>({...v,enabled:e.target.checked}))} className="accent-white"/></label><label className="flex items-center justify-between gap-2 text-[9px] text-white/70">ALGO Pro actif<input type="checkbox" checked={adminVideoSettingsDraft.premiumEnabled} onChange={e=>setAdminVideoSettingsDraft(v=>({...v,premiumEnabled:e.target.checked}))} className="accent-white"/></label><label className="text-[9px] text-white/60">Résolution maximale<select value={adminVideoSettingsDraft.maxOutputHeight} onChange={e=>setAdminVideoSettingsDraft(v=>({...v,maxOutputHeight:Number(e.target.value)}))} className="mt-1 block w-full rounded-lg border border-white/10 bg-[#202631] p-2 text-xs text-white">{[480,720,1080,1440,2160].map(x=><option key={x} value={x}>{x}p</option>)}</select></label><label className="text-[9px] text-white/60">Durée des segments HLS<select value={adminVideoSettingsDraft.segmentSeconds} onChange={e=>setAdminVideoSettingsDraft(v=>({...v,segmentSeconds:Number(e.target.value)}))} className="mt-1 block w-full rounded-lg border border-white/10 bg-[#202631] p-2 text-xs text-white">{[4,6,8,10].map(x=><option key={x} value={x}>{x} secondes</option>)}</select></label><label className="text-[9px] text-white/60">Tentatives maximum<input type="number" min="1" max="10" value={adminVideoSettingsDraft.maxAttempts} onChange={e=>setAdminVideoSettingsDraft(v=>({...v,maxAttempts:Number(e.target.value)}))} className="mt-1 block w-full rounded-lg border border-white/10 bg-[#202631] p-2 text-xs text-white"/></label></div><button onClick={()=>void runAdminVideoAction("settings","",adminVideoSettingsDraft)} disabled={!!adminVideoActionBusy} className="mt-3 rounded-xl bg-white px-4 py-2.5 text-[9px] font-black text-[#11151d] disabled:opacity-40">{adminVideoActionBusy==="settings:settings"?"Enregistrement…":"Enregistrer la configuration"}</button></article>}
                    <article className="overflow-hidden rounded-2xl border border-white/[.08] bg-[#151a23]"><div className="border-b border-white/[.07] p-4"><h3 className="text-[11px] font-black">File des traitements vidéo</h3><p className="mt-1 text-[8px] text-white/40">Les administrateurs peuvent relancer les échecs et demander l'annulation d'un job actif. Les originaux ne sont jamais supprimés.</p></div><div className="space-y-2 p-3">{adminVideoData?.jobs?.map(job=><div key={job.id} className="rounded-xl border border-white/[.06] bg-black/15 p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><b className="block truncate text-[9px]">{job.file_name||job.media_id} · {job.mode==="premium"?"ALGO PRO":"STANDARD"}</b><small className="mt-1 block text-[8px] text-white/40">{job.id} · {job.stage} · {new Date(job.created_at).toLocaleString("fr-FR")}</small></div><span className={`rounded-full px-2 py-1 text-[8px] font-black ${job.status==="completed"?"bg-emerald-300/10 text-emerald-200":job.status==="failed"?"bg-rose-300/10 text-rose-200":job.status==="processing"?"bg-sky-300/10 text-sky-200":"bg-white/10 text-white/60"}`}>{job.status} · {job.progress}%</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-white/75" style={{width:`${Number(job.progress)||0}%`}}/></div>{job.error_message&&<p className="mt-2 text-[8px] leading-4 text-rose-200/80">{job.error_code||"ERREUR"} · {job.error_message}</p>}{adminVideoData?.permissions?.canManageJobs&&<div className="mt-2 flex flex-wrap gap-2">{["failed","cancelled"].includes(job.status)&&<button onClick={()=>void runAdminVideoAction("retry",job.id)} disabled={!!adminVideoActionBusy} className="rounded-lg border border-white/15 px-3 py-1.5 text-[8px] font-bold text-white/80 disabled:opacity-40">Relancer</button>}{["queued","processing"].includes(job.status)&&<button onClick={()=>void runAdminVideoAction("cancel",job.id)} disabled={!!adminVideoActionBusy} className="rounded-lg border border-rose-300/20 px-3 py-1.5 text-[8px] font-bold text-rose-200 disabled:opacity-40">Annuler le traitement</button>}{job.status==="completed"&&<button onClick={()=>void runAdminVideoAction("reprocess",job.id)} disabled={!!adminVideoActionBusy} className="rounded-lg border border-sky-300/20 px-3 py-1.5 text-[8px] font-bold text-sky-100 disabled:opacity-40">Ré-optimiser en version légère</button>}</div>}<details className="mt-3 rounded-lg border border-white/[.06] bg-black/10 p-2"><summary className="cursor-pointer text-[8px] font-bold text-white/55">Inspecter les métadonnées source / sortie</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-[8px] leading-4 text-white/45">{JSON.stringify({mimeType:job.mime_type,sourceBytes:job.source_bytes,source:job.source_metadata||{},output:job.output_metadata||{},manifestReady:Boolean(job.manifest_key)},null,2)}</pre></details></div>)}{!adminVideoData?.jobs?.length&&<p className="p-6 text-center text-[9px] text-white/40">Aucun traitement vidéo enregistré.</p>}</div></article>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2"><article className="rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><h3 className="text-[11px] font-black">Diagnostic technique</h3><div className="mt-3 space-y-2 text-[9px] text-white/60">{[{key:"jobs_table_ready",label:"File vidéo V48"},{key:"variants_table_ready",label:"Versions HLS"},{key:"audit_table_ready",label:"Journal d'audit"}].map(item=><div key={item.key} className="flex items-center justify-between"><span>{item.label}</span><b className={adminVideoData?.diagnostics?.[item.key]===true?"text-emerald-200":"text-rose-200"}>{adminVideoData?.diagnostics?.[item.key]===true?"OK":"Indisponible"}</b></div>)}<small className="block break-all text-white/30">Base : {adminVideoData?.diagnostics?.database_name||"—"} · {adminVideoData?.diagnostics?.database_time?new Date(adminVideoData.diagnostics.database_time).toLocaleString("fr-FR"):""}</small></div></article><article className="rounded-2xl border border-white/[.08] bg-[#151a23] p-4"><h3 className="text-[11px] font-black">Audit administratif immuable</h3><div className="mt-3 max-h-52 space-y-2 overflow-y-auto">{adminVideoData?.audit?.map(entry=><div key={entry.id} className="border-b border-white/[.06] pb-2 last:border-0"><b className="block text-[9px] text-white/80">{entry.action}</b><span className="block text-[8px] text-white/45">{entry.actor_label} · {entry.actor_role} · {entry.target_type} {entry.target_id||""}</span><small className="text-[8px] text-white/30">{new Date(entry.created_at).toLocaleString("fr-FR")}</small></div>)}{!adminVideoData?.audit?.length&&<p className="text-[8px] text-white/35">Aucune action sensible enregistrée pour le moment.</p>}</div><p className="mt-2 text-[8px] text-white/30">Les lignes de ce journal sont protégées contre UPDATE et DELETE par le moteur SQL.</p></article></div>
                    <p className="mt-3 text-[8px] leading-4 text-white/30">Le pipeline utilise FFmpeg et des filtres spatiaux. Il n'emploie pas de modèle neuronal d'IA : un upscale Lanczos ne recrée pas les détails d'une vidéo basse résolution.</p>
                  </section>}
                </div>
              </div>
            </section>
          </>}


          {page === "Événements" && <>
            <SectionTitle eyebrow="SOCIALITY · CONNECT" title="Événements" subtitle="Les événements apparaîtront ici lorsqu'une API serveur sera activée." action={<button disabled title="API événements non activée" className="cursor-not-allowed rounded-full border border-[var(--adaptive-border)] px-4 py-2.5 text-xs font-bold opacity-50">Création bientôt</button>}/>
            {events.length === 0 && <section className="rounded-2xl border border-dashed border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-8 text-center"><Icon name="calendar" size={26} className="mx-auto text-[var(--adaptive-muted)]"/><h3 className="mt-3 text-sm font-bold text-[var(--adaptive-ink)]">Aucun événement serveur disponible</h3><p className="mt-2 text-xs leading-5 text-[var(--adaptive-muted)]">Aucun faux événement n'est affiché. Les événements seront ajoutés après raccordement de leur API.</p></section>}
            <div className="space-y-3">{events.map((event) => <article key={event.id} className="flex flex-wrap items-center gap-4 rounded-[20px] border border-[#343b48] bg-[#171c26] p-4"><div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[#2b2442] text-[#cbbaff]"><b className="text-lg">{event.date ? new Date(event.date).getDate() : "--"}</b><small className="text-[8px] uppercase">{event.date ? new Date(event.date).toLocaleDateString("fr-FR",{month:"short"}) : "Date"}</small></div><div className="min-w-0 flex-1"><h3 className="font-extrabold">{event.title}</h3><p className="mt-1 text-xs text-[#9daabc]">{event.place} · {event.community || "SOCIALITY"} · {event.attendees} participant(s)</p></div><button onClick={() => notify("La participation aux événements n'est pas encore reliée au serveur.")} className="rounded-full bg-[#2b2442] px-4 py-2 text-[10px] font-bold text-[#c9b7ff]">{event.joined ? "Inscrit ✓" : "Participer"}</button></article>)}</div>
          </>}

          {page === "Creator Space" && <>
            <SectionTitle eyebrow="CREATOR SPACE · CREATOR PRO" title="Creator Space" subtitle="Prépare, publie et pilote tes contenus depuis un seul espace." action={<button onClick={openCreateHub} className="rounded-full bg-[#a78bfa] px-4 py-2.5 text-xs font-extrabold text-white">＋ Créer</button>}/>
            <section className="mb-4 rounded-[22px] border border-[#343b48] bg-[#11151d] p-4 text-white"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-black">Traitements vidéo ALGO</h2><p className="mt-1 text-[9px] text-white/45">Progression réelle des versions Standard et Pro lancées depuis ton compte.</p></div><button onClick={()=>void loadCreatorVideoJobs()} disabled={creatorVideoJobsLoading} className="rounded-full border border-white/15 px-3 py-2 text-[9px] font-bold text-white/75">{creatorVideoJobsLoading?"Actualisation…":"Actualiser"}</button></div>{creatorVideoJobsError&&<p role="alert" className="mb-2 text-[9px] text-rose-200">{creatorVideoJobsError}</p>}{creatorVideoJobs.length? <div className="space-y-2">{creatorVideoJobs.slice(0,8).map(job=><div key={job.id} className="rounded-xl border border-white/[.07] bg-white/[.035] p-3"><div className="flex items-center justify-between gap-2"><div className="min-w-0"><b className="block truncate text-[10px]">{job.file_name||"Vidéo"} · {job.mode==="premium"?"ALGO Pro":"Standard"}</b><small className="text-[8px] text-white/40">{job.stage} · {new Date(job.created_at).toLocaleString("fr-FR")}</small></div><span className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-[8px] font-bold">{job.status} · {job.progress}%</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-300" style={{width:`${Number(job.progress)||0}%`}}/></div>{job.status==="failed"&&<div className="mt-2 flex flex-wrap items-center justify-between gap-2"><small className="text-[8px] text-rose-200">{job.error_code||"Traitement interrompu"}{job.error_message?` · ${job.error_message}`:""}</small><button onClick={()=>void retryCreatorVideoJob(job)} className="rounded-full border border-white/15 px-3 py-1.5 text-[8px] font-bold">Relancer</button></div>}{job.status==="completed"&&<small className="mt-2 block text-[8px] text-emerald-200">{(job.output_metadata?.variants||[]).map(v=>`${v.label} ${v.width}×${v.height}${v.upscaled?" · estimé":""}`).join(" · ")||"Versions prêtes"}</small>}<details className="mt-2 rounded-lg border border-white/[.06] bg-black/10 p-2"><summary className="cursor-pointer text-[8px] font-bold text-white/45">Détails qualité · original et résultat</summary><p className="mt-2 text-[8px] leading-4 text-white/50">Source : {job.source_metadata?.sourceResolution||((job.source_metadata?.width&&job.source_metadata?.height)?`${job.source_metadata.width}×${job.source_metadata.height}`:"analyse en attente")} · {(Number(job.source_bytes||job.source_metadata?.sizeBytes||0)/1048576).toFixed(2)} Mo<br/>Sortie : {job.output_metadata?.variants?.length?`${(Number(job.output_metadata?.outputBytes||0)/1048576).toFixed(2)} Mo · ${(job.output_metadata.variants||[]).length} version(s)`:"en attente de génération"}<br/>L'original reste disponible.</p></details></div>)}</div>:<p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[9px] text-white/40">Aucun traitement vidéo lancé pour le moment.</p>}</section>
            <section className="sociality-creator-premium mb-4 flex flex-wrap items-center gap-3 rounded-[20px] border border-white/10 bg-[linear-gradient(110deg,#101012,#25252a_62%,#111113)] p-4 text-white"><span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/[.06]"><Icon name="crown" size={19}/></span><span className="min-w-0 flex-1"><b className="block text-xs">Creator Space · outils Pro</b><small className="mt-1 block text-[9px] text-white/55">Un espace créateur pensé pour évoluer avec Sociality Premium.</small></span><button onClick={()=>goTo("Sociality Premium")} className="rounded-full border border-white/20 bg-white/[.07] px-3 py-2 text-[9px] font-extrabold text-white">Voir Premium</button></section>
            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{[
              {label:"Publications",value:creatorStats?.summary?.posts},
              {label:"Réactions",value:creatorStats?.summary?.reactions},
              {label:"Commentaires",value:creatorStats?.summary?.comments},
              {label:"Abonnés",value:creatorStats?.summary?.followers},
            ].map(x=><div key={x.label} className="rounded-[18px] border border-[#343b48] bg-[#171c26] p-3"><b className="block text-xl">{Number.isFinite(Number(x.value)) ? Number(x.value).toLocaleString("fr-FR") : "—"}</b><small className="text-[9px] text-[#9daabc]">{x.label} · données serveur</small></div>)}</div>
            <section className="mb-4 rounded-[20px] border border-[#343b48] bg-[#171c26] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-black">Activité des 30 derniers jours</h3><p className="mt-1 text-[10px] text-[#9daabc]">Publications, réactions et commentaires réellement enregistrés.</p></div><span className="rounded-full border border-[#343b48] px-2.5 py-1 text-[9px] font-bold text-[#9daabc]">{creatorStats?.daily?.length || 0}/30 jours</span></div>
              {creatorStats?.daily?.length ? <div className="mt-4 space-y-2">{creatorStats.daily.slice(-14).map((day)=>{const total=Number(day.posts||0)+Number(day.reactions||0)+Number(day.comments||0);const maximum=Math.max(1,...creatorStats.daily.slice(-14).map((item)=>Number(item.posts||0)+Number(item.reactions||0)+Number(item.comments||0)));return <div key={day.day} className="grid grid-cols-[48px_minmax(0,1fr)_32px] items-center gap-2"><span className="text-[9px] text-[#8f9bad]">{new Intl.DateTimeFormat("fr-FR",{day:"2-digit",month:"2-digit"}).format(new Date(`${day.day}T12:00:00`))}</span><div className="h-2 overflow-hidden rounded-full bg-[#252c37]"><div className="h-full rounded-full bg-[#bdbdbd]" style={{width:`${total ? Math.max(2,total/maximum*100) : 0}%`}}/></div><b className="text-right text-[9px] text-[#c4cbd6]">{total}</b></div>;})}</div> : <p className="mt-4 rounded-xl border border-dashed border-[#343b48] p-5 text-center text-[10px] text-[#9daabc]">Les activités apparaîtront ici après les premières interactions serveur.</p>}
              <p className="mt-3 text-[9px] leading-4 text-[#77859a]">{creatorStats?.availability?.note || "Les vues, la portée, le temps de visionnage et le taux de complétion ne sont pas encore instrumentés. Aucun chiffre fictif n'est affiché."}</p>
            </section>
            <section className="mb-4 rounded-[20px] border border-[#343b48] bg-[#171c26] p-4"><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-black">Calendrier éditorial</h3><p className="mt-1 text-[10px] text-[#9daabc]">Brouillons et publications planifiées sur cet appareil.</p></div><button onClick={()=>goTo("Brouillons")} className="rounded-full border border-[#4b4268] px-3 py-2 text-[9px] font-bold text-[#cbbaff]">Gérer</button></div>{scheduledPosts.length?scheduledPosts.slice(0,4).map(item=><div key={item.id} className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-[#202631] p-3"><span className="min-w-0"><b className="block truncate text-[10px]">{item.text||"Publication planifiée"}</b><small className="text-[9px] text-[#9daabc]">{new Date(item.scheduledAt).toLocaleString("fr-FR")}</small></span><button onClick={()=>setScheduledPosts(v=>v.filter(x=>x.id!==item.id))} className="text-[9px] font-bold text-[#e4aebe]">Annuler</button></div>):<p className="mt-3 text-[10px] text-[#9daabc]">Aucune publication programmée.</p>}</section><div className="mb-4 grid gap-3 sm:grid-cols-2"><button onClick={openVideoStudio} className="group flex items-center gap-4 rounded-[22px] border border-[#51456f] bg-gradient-to-br from-[#302544] to-[#171c26] p-4 text-left transition hover:-translate-y-0.5 hover:border-[#a78bfa]"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#a78bfa] text-white shadow-[0_8px_24px_rgba(167,139,250,.25)]"><Icon name="videoCamera" size={22}/></span><span className="min-w-0 flex-1"><b className="block text-sm">Studio Réel</b><small className="mt-1 block text-[10px] leading-4 text-[#aeb6c6]">Montage, filtres, son, vitesse et aperçu vertical.</small></span><Icon name="arrow" className="text-[#cbbaff]"/></button><button onClick={() => { setStoryText(""); setStoryMedia(null); setModal("story"); }} className="group flex items-center gap-4 rounded-[22px] border border-[#51456f] bg-gradient-to-br from-[#2c2940] to-[#171c26] p-4 text-left transition hover:-translate-y-0.5 hover:border-[#a78bfa]"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#44365f] text-[#e3d8ff]"><Icon name="layers" size={22}/></span><span className="min-w-0 flex-1"><b className="block text-sm">Studio Story</b><small className="mt-1 block text-[10px] leading-4 text-[#aeb6c6]">Mise en page 9:16, texte, couleurs et audience.</small></span><Icon name="arrow" className="text-[#cbbaff]"/></button></div>
            <div className="grid gap-3 md:grid-cols-2"><section className="rounded-[20px] border border-[#343b48] bg-[#171c26] p-4"><h3 className="font-extrabold">Publications récentes</h3>{posts.filter((post)=>post.own).slice(0,5).map((post)=><div key={post.id} className="mt-3 flex items-center justify-between gap-2 border-t border-[#303743] pt-3"><span className="min-w-0 truncate text-xs text-[#bdc6d5]">{post.text || "Publication média"}</span><span className="shrink-0 text-[9px] text-[#91a0b3]">♥ {post.likes||0} · ◌ {post.comments||0}</span></div>)}</section><section className="rounded-[20px] border border-[#343b48] bg-[#171c26] p-4"><h3 className="font-extrabold">Programmation</h3>{scheduledPosts.length ? scheduledPosts.map((item)=><div key={item.id} className="mt-3 border-t border-[#303743] pt-3"><p className="text-xs">{item.text}</p><p className="mt-1 text-[9px] text-[#9daabc]">Prévu : {new Date(item.scheduledAt).toLocaleString("fr-FR")}</p><button onClick={()=>publishScheduledNow(item)} className="mt-2 text-[9px] font-bold text-[#a78bfa]">Publier maintenant</button></div>) : <p className="mt-3 text-xs text-[#8f9bad]">Aucune publication programmée.</p>}</section></div>
          </>}

          {page === "Studio vidéo" && <VideoStudioPro onClose={() => goTo("Creator Space")} onNotify={notify} onPublish={publishStudioVideo} isAuthenticated={serverAuthStatus === "authenticated"} isPremium={String(profile.subscriptionTier || "free").toLowerCase() !== "free" || ["admin","semi_admin","semi-admin","super_admin","super-admin"].includes(String(profile.role || "").toLowerCase())} />}

          {page === "Brouillons" && <>
            <SectionTitle eyebrow="CREATOR SPACE" title="Brouillons" subtitle="Reprends une création là où tu l'as laissée."/>
            {drafts.length ? <div className="space-y-3">{drafts.map((item)=><article key={item.id} className="rounded-[18px] border border-[#343b48] bg-[#171c26] p-4"><p className="text-sm font-bold">{item.text || "Brouillon sans texte"}</p><p className="mt-1 text-[10px] text-[#9daabc]">{item.category} · modifié {new Date(item.updatedAt).toLocaleString("fr-FR")}</p><div className="mt-3 flex gap-2"><button onClick={()=>openDraft(item)} className="rounded-full bg-[#a78bfa] px-4 py-2 text-[10px] font-bold text-white">Continuer</button><button onClick={()=>setDrafts((current)=>current.filter((entry)=>entry.id!==item.id))} className="rounded-full border border-[#424b5a] px-4 py-2 text-[10px] font-bold text-[#b6c0cf]">Supprimer</button></div></article>)}</div> : <p className="rounded-[18px] bg-[#171c26] p-8 text-center text-sm text-[#9daabc]">Aucun brouillon enregistré.</p>}
          </>}

          {page === "Souvenirs" && <>
            <SectionTitle eyebrow="MEMORIES" title="Tes souvenirs" subtitle="Stories archivées, moments et collections éphémères."/>
            <div className="mb-4 grid grid-cols-2 gap-3">{highlights.map((item)=><article key={item.id} className="overflow-hidden rounded-[18px] border border-[#343b48] bg-[#171c26]"><button onClick={()=>{void openStory(item.story);}} className="block w-full p-3 text-left">{item.story?.media?<img src={item.story.media} alt="Couverture de story à la une" className="mb-2 h-24 w-full rounded-xl object-cover"/>:<span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-[#2b2442] text-[#cbbaff]">✦</span>}<b className="block truncate text-xs">{item.title}</b><small className="text-[9px] text-[#8f9bad]">Story à la une · synchronisée</small></button><div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-2"><button onClick={()=>void renameHighlight(item)} className="text-[9px] font-bold text-white/55 hover:text-white">Renommer</button><button onClick={()=>void deleteHighlight(item)} className="text-[9px] font-bold text-white/55 hover:text-red-300">Retirer de la une</button></div></article>)}</div>
            <h3 className="mb-3 text-sm font-extrabold">Archive des stories</h3>{storyArchive.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{storyArchive.map((story)=><button key={story.id} onClick={()=>{void openStory(story);}} className="rounded-[18px] border border-[#343b48] bg-[#171c26] p-4 text-left">{story.media && (story.mediaType === "video" ? <video src={story.media} className="mb-2 h-20 w-full rounded-lg object-cover"/> : <img src={story.media} alt="Souvenir" className="mb-2 h-20 w-full rounded-lg object-cover"/>)}<p className="line-clamp-3 text-sm font-bold">{story.text || "Story média"}</p><small className="mt-2 block text-[9px] text-[#9daabc]">{new Date(story.createdAt).toLocaleDateString("fr-FR")}</small><span onClick={(event)=>{event.stopPropagation();createHighlight(story);}} className="mt-2 inline-block text-[9px] font-bold text-[#a78bfa]">Ajouter à la une</span></button>)}</div> : <p className="rounded-[18px] bg-[#171c26] p-8 text-center text-xs text-[#9daabc]">Les stories expirées apparaîtront ici. Les stories de ta session restent visibles dans le fil.</p>}
          </>}

          {page === "Collections" && <>
            <SectionTitle eyebrow="PERSONAL LIBRARY" title="Collections" subtitle="Organise les contenus que tu veux retrouver." action={<button onClick={()=>{setAlgoInput("Crée une collection ");setShowAlgoInfo(true);}} className="rounded-full bg-[#a78bfa] px-4 py-2.5 text-xs font-extrabold text-white">＋ Via ALGO</button>}/>
            <div className="grid gap-3 sm:grid-cols-2">{algoCollections.map((collection)=><section key={collection.id} className="rounded-[18px] border border-[#343b48] bg-[#171c26] p-4"><h3 className="font-extrabold">{collection.name}</h3><p className="mt-1 text-[10px] text-[#9daabc]">{collection.items.length} élément(s)</p>{collection.items.map((item)=><p key={item.id} className="mt-2 truncate text-xs text-[#c5cbd7]">• {item.title}</p>)}</section>)}<section className="rounded-[18px] border border-[#343b48] bg-[#171c26] p-4"><h3 className="font-extrabold">Publications enregistrées</h3><p className="mt-1 text-[10px] text-[#9daabc]">{posts.filter((post)=>saved[post.id]).length} publication(s)</p><button onClick={()=>goTo("Enregistrés")} className="mt-3 rounded-full bg-[#2b2442] px-4 py-2 text-[10px] font-bold text-[#c9b7ff]">Ouvrir les favoris</button></section></div>
          </>}

          {page === "Historique" && <>
            <SectionTitle eyebrow="WATCH HISTORY" title="Historique" subtitle="Retrouve les contenus que tu as consultés sur cet appareil." action={<button onClick={()=>setWatchHistory([])} className="rounded-full border border-[#343b48] px-3 py-2 text-[10px] font-bold text-[#aab5c5]">Effacer</button>}/>
            {watchHistory.length ? <div className="space-y-2">{watchHistory.map((item)=><div key={item.id} className="flex items-center gap-3 rounded-[16px] border border-[#343b48] bg-[#171c26] p-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2b2442] text-[#a78bfa]"><Icon name="play" size={18}/></span><span className="min-w-0 flex-1"><b className="block truncate text-xs">{item.title}</b><small className="text-[9px] text-[#8f9bad]">{item.author} · {Math.round(item.seconds)} s regardées</small></span><small className="text-[9px] text-[#8f9bad]">{new Date(item.lastSeen).toLocaleDateString("fr-FR")}</small></div>)}</div> : <p className="rounded-[18px] bg-[#171c26] p-8 text-center text-xs text-[#9daabc]">Ton historique de visionnage est vide.</p>}
          </>}

          {page === "Identité" && <>
            <SectionTitle eyebrow="SOCIALITY IDENTITY" title="Ton identité numérique" subtitle="Une identité sociale locale, avec permissions de partage configurables." action={<button onClick={()=>goTo("F&T ID")} className="rounded-full border border-[#51456f] px-3 py-2 text-[9px] font-bold text-[#cbbaff]">Ouvrir F&T ID</button>}/>
            <section className="rounded-[22px] border border-[#343b48] bg-[#171c26] p-5"><div className="flex items-center gap-3"><Avatar person={profile} size="h-16 w-16"/><div><h3 className="text-lg font-black">{profile.name}</h3><p className="text-xs text-[#9daabc]">{profile.handle} · SOCIALITY ID</p></div></div><div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="text-[10px] font-bold text-[#9daabc]">Lien public<input value={profileLink} onChange={(event)=>setProfileLink(event.target.value)} placeholder="https://..." className="mt-1 w-full rounded-xl bg-[#222934] p-3 text-xs text-white outline-none"/></label><label className="text-[10px] font-bold text-[#9daabc]">Identifiant local<input readOnly value={`SOC-${String(profile.handle||"@member").replace(/\W/g,"").toUpperCase()}`} className="mt-1 w-full rounded-xl bg-[#222934] p-3 text-xs text-white outline-none"/></label></div><p className="mt-3 text-[10px] leading-5 text-[#7f8a9c]">Cet identifiant n'est pas encore partagé avec les services externes. La liaison multi-services sera faite lors de l'intégration serveur de F&T Identity.</p><div className="mt-4 flex flex-wrap gap-2"><button onClick={()=>{setProfileDraft({name:profile.name,handle:profile.handle,nickname:profile.nickname||"",bio:profile.bio,accountType:profile.accountType||"personal",links:profileLinksToDraft(profile.profileLinks)});setModal("profile");}} className="rounded-full bg-[#a78bfa] px-4 py-2.5 text-xs font-bold text-white">Modifier mon identité</button><button onClick={()=>{const data=window.localStorage.getItem(STORAGE_KEY)||"{}";const blob=new Blob([data],{type:"application/json"});const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download="sociality-local-backup.json";link.click();URL.revokeObjectURL(url);notify("Sauvegarde locale téléchargée.");}} className="rounded-full border border-[#424b5a] px-4 py-2.5 text-xs font-bold text-[#b6c0cf]">Exporter mes données</button></div></section>
          </>}

          {page === "Sécurité" && <>
            <SectionTitle eyebrow="PRIVACY & SAFETY" title="Sécurité et confidentialité" subtitle="Gère les règles de visibilité et les personnes autorisées à te contacter. Les choix serveur sont appliqués par les API concernées."/>
            {serverAuthStatus !== "authenticated" ? <div className="mb-3 rounded-2xl border border-amber-300/20 bg-amber-300/[.06] p-4 text-xs text-amber-100">Connecte-toi pour charger et modifier les règles de confidentialité enregistrées sur le serveur.</div> : <>
              <section className="mb-3 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-black">Confidentialité, information par information</h3><p className="mt-1 text-[10px] text-[#9daabc]">Les règles sont vérifiées dans les routes serveur du profil, de la recherche, des publications, des Réels et des commentaires.</p></div><button onClick={() => void loadServerPrivacy()} disabled={serverPrivacyLoading} className="rounded-full border border-[#424b5a] px-3 py-2 text-[9px] font-bold disabled:opacity-50">{serverPrivacyLoading ? "Chargement…" : "Actualiser"}</button></div>
                {serverPrivacyError && <p role="alert" className="mt-3 rounded-xl bg-rose-400/10 p-3 text-[10px] text-rose-200">{serverPrivacyError}</p>}
                <div className="mt-3 grid gap-2 sm:grid-cols-2">{PROFILE_PRIVACY_FIELDS_UI.map(([field,label]) => <label key={field} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-white/[.06] bg-[#202631] p-3"><span className="min-w-0 text-[10px] font-semibold">{label}</span><select value={profilePrivacyFields[field] || "private"} disabled={serverPrivacyLoading || serverPrivacySaving === field} onChange={(event) => void saveProfilePrivacyField(field,event.target.value)} className="max-w-[130px] rounded-lg border border-white/10 bg-[#151a23] px-2 py-2 text-[9px] text-white disabled:opacity-50">{PROFILE_PRIVACY_LEVELS.map(([value,text]) => <option key={value} value={value}>{text}</option>)}</select></label>)}</div>
              </section>
              <section className="mb-3 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4 sm:p-5"><h3 className="text-sm font-black">Qui peut t’envoyer une demande de message ?</h3><p className="mt-1 text-[10px] text-[#9daabc]">Les conversations mutuelles et les demandes suivent cette règle côté serveur.</p><select value={messagingAllowFrom} disabled={serverPrivacySaving === "messaging"} onChange={(event) => void saveMessagingPrivacy(event.target.value)} className="mt-3 w-full rounded-xl border border-white/10 bg-[#202631] px-3 py-3 text-xs text-white"><option value="everyone">Tout le monde</option><option value="followers">Mes abonnés</option><option value="friends">Amis (abonnements mutuels)</option><option value="nobody">Personne</option></select></section>
            </>}
            <section className="mb-3 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4"><div className="flex items-center justify-between gap-4"><span className="min-w-0"><b className="block text-xs">Profil privé</b><small className="mt-1 block text-[10px] leading-4 text-[#8f9bad]">Réglage serveur : les abonnements nécessitent ton accord et les publications/médias sont protégés contre les visiteurs non acceptés.</small></span><button type="button" disabled={serverPrivacySaving === "account" || serverAuthStatus !== "authenticated"} onClick={() => void saveAccountPrivacy(profile.isPrivate !== true)} className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${profile.isPrivate ? "bg-[#9878ff]" : "bg-[#3b4352]"}`} role="switch" aria-checked={profile.isPrivate === true} aria-label="Activer ou désactiver le profil privé"><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${profile.isPrivate ? "left-6" : "left-1"}`}/></button></div><p className="mt-2 text-[9px] font-semibold text-[#a78bfa]">{serverPrivacySaving === "account" ? "Enregistrement…" : profile.isPrivate ? "Actuellement privé" : "Actuellement public"}</p></section>
            <section className="space-y-3 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4">{[{key:"showActivity",label:"Afficher mon activité",desc:"Préférence d'interface locale ; le statut d'activité serveur reste privé par défaut."},{key:"filterComments",label:"Filtrer les commentaires",desc:"Active le filtre local des mots masqués dans les nouveaux commentaires."},{key:"allowMentions",label:"Autoriser les mentions",desc:"Contrôle les mentions dans les contenus enregistrés sur cet appareil."},{key:"twoFactorDemo",label:"Vérification en deux étapes (aperçu)",desc:"L'authentification renforcée F&T ID n'est pas encore activée dans cette bêta."}].map((item)=><div key={item.key} className="flex items-center justify-between gap-4 border-b border-[#303743] pb-3 last:border-0"><span><b className="block text-xs">{item.label}</b><small className="mt-1 block text-[10px] leading-4 text-[#8f9bad]">{item.desc}</small></span><button onClick={()=>setPrivacySettings((current)=>({...current,[item.key]:!current[item.key]}))} className={`relative h-7 w-12 shrink-0 rounded-full transition ${privacySettings[item.key] ? "bg-[#9878ff]" : "bg-[#3b4352]"}`} role="switch" aria-checked={!!privacySettings[item.key]}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${privacySettings[item.key] ? "left-6" : "left-1"}`}/></button></div>)}</section>
            <section className="mt-3 rounded-[22px] border border-[#343b48] bg-[#171c26] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span><b className="text-sm">Demandes d'abonnement</b><small className="mt-1 block text-[10px] text-[#8f9bad]">Accepte ou refuse les personnes qui souhaitent suivre ton profil.</small></span><button type="button" onClick={() => void loadFollowRequests()} disabled={followRequestsLoading} className="rounded-full border border-white/15 px-3 py-2 text-[9px] font-bold">{followRequestsLoading ? "Chargement…" : "Actualiser"}</button></div><div className="mt-3 space-y-2">{followRequests.length ? followRequests.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[.07] bg-white/[.03] p-3"><Avatar person={{name:item.user?.displayName,avatar:item.user?.avatarUrl}} size="h-9 w-9"/><span className="min-w-0 flex-1"><b className="block truncate text-[10px]">{item.user?.displayName || "Membre"}</b><small className="block truncate text-[9px] text-white/45">@{item.user?.username || "membre"}</small></span><button type="button" disabled={followRequestAction === item.id} onClick={() => void respondToFollowRequest(item.id,"accept")} className="rounded-full bg-[#a78bfa] px-3 py-2 text-[9px] font-extrabold text-white disabled:opacity-50">Accepter</button><button type="button" disabled={followRequestAction === item.id} onClick={() => void respondToFollowRequest(item.id,"reject")} className="rounded-full border border-white/15 px-3 py-2 text-[9px] font-bold text-white/70 disabled:opacity-50">Refuser</button></div>) : <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-[#8f9bad]">{followRequestsLoading ? "Chargement des demandes…" : "Aucune demande en attente."}</p>}</div></section>
            <div className="mt-4 grid gap-3 sm:grid-cols-2"><section className="rounded-[20px] border border-[#343b48] bg-[#171c26] p-4"><h3 className="font-extrabold">Personnes bloquées</h3>{blockedUsers.length ? blockedUsers.map((name)=><div key={name} className="mt-2 flex items-center justify-between text-xs">{name}<button onClick={()=>setBlockedUsers((current)=>current.filter((entry)=>entry!==name))} className="text-[#a78bfa]">Débloquer</button></div>) : <p className="mt-2 text-[10px] text-[#8f9bad]">Aucune personne bloquée.</p>}</section><section className="rounded-[20px] border border-[#343b48] bg-[#171c26] p-4"><h3 className="font-extrabold">Signalements</h3><p className="mt-2 text-[10px] text-[#8f9bad]">Les signalements envoyés depuis une publication sont désormais transmis au centre de modération SOCIALITY et traités côté serveur.</p></section></div>
          </>}

          {page === "Paramètres" && <>
            <SectionTitle eyebrow="PREFERENCES" title="Paramètres" subtitle="Préférences d'interface locales. Les notifications persistantes et leur distribution nécessitent encore leur service serveur."/>
            <section className="sociality-welcome-replay-card mb-3 flex flex-wrap items-center gap-3 rounded-[20px] border border-violet-300/15 bg-[linear-gradient(120deg,#171522,#211c31)] p-4 text-white">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-violet-200/20 bg-violet-300/10 text-xl text-violet-100">✦</span>
              <span className="min-w-0 flex-1"><b className="block text-sm">Revoir l'accueil de SOCIALITY</b><small className="mt-1 block text-[10px] leading-4 text-white/55">Relancer l'introduction cinématique et la présentation d'ALGO. Tes contenus et préférences actuels restent conservés.</small></span>
              <button type="button" onClick={() => { setAlgoFirstRunReplayOnly(true); setAlgoFirstRunInitialStep(0); setShowAlgoFirstRun(false); setShowBrandIntro(true); }} className="rounded-full bg-white px-4 py-2.5 text-[10px] font-black text-[#15131d]">Revoir</button>
            </section>
            <section className="mb-3 flex flex-wrap items-center gap-3 rounded-[20px] border border-white/10 bg-[linear-gradient(120deg,#151a23,#242330)] p-4 text-white"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[.06] text-lg">＋</span><span className="min-w-0 flex-1"><b className="block text-sm">Installer SOCIALITY</b><small className="mt-1 block text-[10px] text-white/55">Accède à l’application depuis ton ordinateur ou ton écran d’accueil. Les instructions s’adaptent à ton navigateur.</small></span><button type="button" onClick={openSocialityInstall} className="rounded-full bg-white px-4 py-2.5 text-[10px] font-black text-[#101116]">Installer</button></section>
            <button type="button" onClick={()=>goTo('Bêta')} className="mb-3 flex w-full items-center justify-between rounded-[18px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-4 text-left text-[var(--adaptive-ink)]"><span><b className="block text-xs">SOCIALITY BETA · Centre de retours</b><small className="mt-1 block text-[10px] text-[var(--adaptive-muted)]">Signaler un problème et consulter les nouveautés.</small></span><Icon name="arrow" size={16}/></button>
            <section className="mb-3 flex flex-wrap items-center gap-3 rounded-[20px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-4 text-[var(--adaptive-ink)]"><span className="min-w-0 flex-1"><b className="block text-sm">Session du compte</b><small className="mt-1 block text-[11px] text-[var(--adaptive-muted)]">{serverAuthStatus === "authenticated" ? `Connecté en tant que ${profile.handle || profile.name}.` : "Aucune session active."}</small></span>{serverAuthStatus === "authenticated" ? <div className="flex flex-wrap gap-2"><button onClick={()=>{if(window.confirm("Fermer la session actuelle et revenir à la connexion pour utiliser un autre compte ?")) logoutSociality();}} className="rounded-full border border-[var(--adaptive-border)] px-4 py-2.5 text-xs font-bold">Changer de compte</button><button onClick={logoutSociality} className="rounded-full border border-red-500/40 px-4 py-2.5 text-xs font-bold text-red-600">Se déconnecter</button></div> : <a href="/connexion" className="rounded-full border border-[var(--adaptive-border)] px-4 py-2.5 text-xs font-bold">Se connecter</a>}</section>
            <section className="mb-3 rounded-[20px] border border-[#e3e5eb] bg-white/90 p-4"><div className="flex flex-wrap items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eee9fb] text-[#7959ca]"><Icon name="image" size={19}/></span><div className="min-w-0 flex-1"><h3 className="text-sm font-black text-[#303441]">Fond d'écran</h3><p className="mt-1 text-[10px] text-[#777d89]">Ambiance actuelle : {{city:"City — ville en construction",minimal:"Minimal — blanc architectural",night:"Fond 2 — fumée monochrome (migration historique)","blue-depth":"Blue Depth — profondeur bleue","golden-hour":"Golden Hour — lumière urbaine",...Object.fromEntries(Array.from({length:9},(_,index)=>[`fond-${index+1}`,`Fond ${index+1}${index===1?" · fond principal":""}`]))}[wallpaperStyle] || "Fond 2 — fumée monochrome"}.</p></div><button onClick={()=>setModal("wallpaper-picker")} className="rounded-full bg-[#eee9fb] px-4 py-2.5 text-[10px] font-extrabold text-[#684bb3]">Changer</button></div></section>
            <section className="rounded-[20px] border border-[#343b48] bg-[#171c26] p-4"><h3 className="font-extrabold">Notifications</h3>{[{key:"likes",label:"J'aime et réactions"},{key:"comments",label:"Commentaires et réponses"},{key:"follows",label:"Nouveaux abonnés"},{key:"messages",label:"Messages"},{key:"groups",label:"Communautés et événements"}].map((item)=><div key={item.key} className="mt-3 flex items-center justify-between border-b border-[#303743] pb-3 last:border-0"><span className="text-xs text-[#c5cbd7]">{item.label}</span><button onClick={()=>setNotificationSettings((current)=>({...current,[item.key]:!current[item.key]}))} className={`rounded-full px-3 py-1.5 text-[9px] font-bold ${notificationSettings[item.key] ? "bg-[#2b2442] text-[#c9b7ff]" : "bg-[#222934] text-[#8995a8]"}`}>{notificationSettings[item.key] ? "Activé" : "Désactivé"}</button></div>)}</section>
            <section className="mt-3 rounded-[20px] border border-[#343b48] bg-[#171c26] p-4"><h3 className="font-extrabold">Amis proches</h3><p className="mt-1 text-[10px] text-[#8f9bad]">Choisis les personnes qui verront les stories réservées à ton cercle.</p>{chatContacts.length ? chatContacts.map((person)=><div key={person.id} className="mt-3 flex items-center gap-3"><Avatar person={person} size="h-8 w-8"/><span className="flex-1 text-xs">{person.name}</span><button onClick={()=>addCloseFriend(person)} className={`rounded-full px-3 py-1.5 text-[9px] font-bold ${closeFriends.includes(person.id) ? "bg-[#2b2442] text-[#c9b7ff]" : "bg-[#222934] text-[#9daabc]"}`}>{closeFriends.includes(person.id) ? "Ajouté" : "Ajouter"}</button></div>) : <p className="mt-3 rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-[#8f9bad]">Tes vrais contacts apparaîtront ici lorsque tu en auras ajouté.</p>}</section>
          </>}

          {page === "Profil" && <>
            <SectionTitle eyebrow="Ton espace personnel" title="Profil" subtitle="Présente-toi et retrouve tes publications." action={<div className="flex flex-wrap gap-2"><button onClick={() => { setProfileDraft({ name: profile.name, handle: profile.handle, nickname: profile.nickname || "", bio: profile.bio, accountType: profile.accountType || "personal", isPrivate: profile.isPrivate === true, links: profileLinksToDraft(profile.profileLinks) }); setModal("profile"); }} className="rounded-xl border border-[#343a47] bg-[#171c26] px-3.5 py-2.5 text-xs font-extrabold text-[#c4cad7] hover:bg-[#1b202a]">Modifier le profil</button><button onClick={()=>setModal("profile-design")} className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-raised)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--ui-text)]">Personnaliser l’apparence</button></div>}/>
            {serverAuthStatus === "authenticated" && !profileViewUser && <section className="sociality-account-management mb-4 flex flex-wrap items-center gap-3 rounded-[20px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] p-3.5 text-[var(--adaptive-ink)]"><span className="min-w-0 flex-1"><b className="block text-xs">Gestion de ton compte</b><small className="mt-1 block text-[10px] text-[var(--adaptive-muted)]">Changer de compte ou fermer cette session.</small></span><button onClick={()=>{if(window.confirm("Fermer la session actuelle et revenir à la connexion pour utiliser un autre compte ?")) logoutSociality();}} className="rounded-full border border-[var(--adaptive-border)] px-3.5 py-2 text-[10px] font-bold">Changer de compte</button><button onClick={logoutSociality} className="rounded-full border border-red-500/40 px-3.5 py-2 text-[10px] font-bold text-red-600">Se déconnecter</button></section>}
            <section data-profile-surface={profileAppearance.surface} data-profile-layout={profileAppearance.layout} className="profile-canvas-card sociality-profile-mobile-card mb-5 overflow-hidden rounded-[25px] border border-[#303744] bg-[#171c26] shadow-[0_16px_42px_rgba(0,0,0,.25)]" style={{"--profile-accent":profileAppearance.accent,"--profile-card-radius":`${profileAppearance.layout === "spotlight" ? 30 : profileAppearance.layout === "minimal" ? 16 : 24}px`}}>
              <div className="relative h-36 overflow-hidden sm:h-48">
                {profileBanner ? <img src={profileBanner} alt="Bannière du profil" className="h-full w-full object-cover" style={{objectPosition:`${profileAppearance.bannerCrop?.x ?? 50}% ${profileAppearance.bannerCrop?.y ?? 50}%`,transform:`scale(${(profileAppearance.bannerCrop?.scale ?? 100)/100})`}}/> : <div className="h-full w-full bg-[radial-gradient(ellipse_at_20%_20%,rgba(167,139,250,.52),transparent_36%),linear-gradient(120deg,#171c26,#302744_55%,#111720)]"/>}
                <div className="absolute inset-0 bg-gradient-to-t from-[#171c26]/80 via-transparent to-black/10"/>
                <div className="sociality-profile-banner-actions absolute right-3 top-3 flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={() => bannerFileInputRef.current?.click()} disabled={Boolean(profileMediaUploading)} className={`flex cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-black/55 px-3 py-2 text-[9px] font-bold text-white backdrop-blur-lg disabled:cursor-wait disabled:opacity-60`}><Icon name="image" size={13}/> {profileMediaUploading === "banner" ? "Envoi de la bannière…" : "Modifier la bannière"}</button>
                  <input ref={bannerFileInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="sr-only" aria-label="Choisir une bannière de profil" disabled={Boolean(profileMediaUploading)} onChange={(event)=>handleProfileImageSelect(event,"banner")}/>
                  {profileBanner && <button onClick={()=>removeProfileMedia("banner")} className="rounded-full border border-white/25 bg-black/45 px-3 py-2 text-[9px] font-bold text-white backdrop-blur-lg">Retirer</button>}
                </div>
              </div>
              <div className="relative px-4 pb-5 sm:px-6">
                <div className="sociality-profile-identity-row -mt-11 flex flex-wrap items-end gap-3 sm:-mt-14 sm:gap-4">
                  <div className="sociality-profile-photo-wrap relative h-[100px] w-[100px] shrink-0 overflow-visible rounded-full border-[4px] border-[#171c26] bg-[#171c26] shadow-xl">
                    <Avatar person={profile} size="h-full w-full" imageStyle={{objectPosition:`${profileAppearance.avatarCrop?.x ?? 50}% ${profileAppearance.avatarCrop?.y ?? 50}%`,transform:`scale(${(profileAppearance.avatarCrop?.scale ?? 100)/100})`}}/>
                    <button type="button" onClick={() => avatarFileInputRef.current?.click()} disabled={Boolean(profileMediaUploading)} className="absolute bottom-0 right-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-[#171c26] bg-[#a78bfa] text-white shadow-lg disabled:cursor-wait disabled:opacity-60" title={profileMediaUploading === "avatar" ? "Envoi en cours…" : "Changer la photo de profil"} aria-label="Changer la photo de profil"><Icon name={profileMediaUploading === "avatar" ? "loader" : "image"} size={15}/></button>
                    <input ref={avatarFileInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="sr-only" aria-label="Choisir une photo de profil" disabled={Boolean(profileMediaUploading)} onChange={(event)=>handleProfileImageSelect(event,"avatar")}/>
                  </div>
                  <div className="min-w-0 flex-1 pb-1"><div className="flex flex-wrap items-center gap-2"><h2 className="sociality-own-profile-name text-xl font-black text-[#f4f6fb]">{profile.nickname || profile.name}</h2><IdentityBadgeList identity={profile} compact/></div><div className="mt-1 flex flex-wrap items-center gap-2"><p className="text-xs text-[#9daabc]">{profile.handle} · Membre SOCIALITY</p><IdentityTypePill accountType={profile.accountType}/></div>{profile.nickname && <p className="mt-1 text-[9px] text-[#8794a8]">Nom : {profile.name}</p>}</div>
                  <button onClick={() => { setProfileDraft({ name: profile.name, handle: profile.handle, nickname: profile.nickname || "", bio: profile.bio, accountType: profile.accountType || "personal", links: profileLinksToDraft(profile.profileLinks) }); setModal("profile"); }} className="mb-1 rounded-full border border-[#454e5e] bg-[#222934] px-4 py-2.5 text-[10px] font-extrabold text-[#e5e9f1] hover:bg-[#2b3341]">Modifier le profil</button>
                </div>
                {(profile.avatarMediaKey || String(profile.avatar || "").startsWith("/api/profile/media/")) && <button onClick={()=>removeProfileMedia("avatar")} className="mt-2 text-[9px] font-semibold text-[#9daabc] hover:text-white">Supprimer la photo</button>}
                {profileAppearance.showBio && <p className="mt-3 max-w-2xl whitespace-pre-wrap text-sm leading-6 text-[#c3ccda]">{profile.bio || "Aucune biographie pour le moment."}</p>}{Array.isArray(profile.profileLinks) && profile.profileLinks.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{profile.profileLinks.slice(0,5).map((item,index)=><a key={`my-profile-link-${index}`} href={item.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-white/15 bg-white/[.06] px-3 py-2 text-[9px] font-bold text-white/85 hover:bg-white/[.12]">{item.label || "Lien"} ↗</a>)}</div>}
                {profileAppearance.showStats && <div className="sociality-profile-stats mt-5 grid grid-cols-4 gap-1 border-t border-[#303744] pt-4 sm:gap-3">
                  <div className="text-center"><b className="text-lg font-black text-white">{getAccountPosts(profile).length}</b><p className="text-[9px] text-[#8794a8]">Publications</p></div>
                  <button onClick={()=>{setProfileListTarget({person:profile,type:"followers"});setModal("profile-list");}} className="text-center"><b className="text-lg font-black text-white">{getAccountFollowers(profile).length}</b><p className="text-[9px] text-[#8794a8]">Abonnés</p></button>
                  <button onClick={()=>{setProfileListTarget({person:profile,type:"following"});setModal("profile-list");}} className="text-center"><b className="text-lg font-black text-white">{getAccountFollowing(profile).length}</b><p className="text-[9px] text-[#8794a8]">Abonnements</p></button>
                  <div className="text-center"><b className="text-lg font-black text-white">{getAccountLikes(profile)}</b><p className="text-[9px] text-[#8794a8]">J'aime</p></div>
                </div>}
                <div className="sociality-own-profile-actions mt-4 flex flex-wrap gap-2"><button onClick={() => notify("Le partage public sera activé après connexion du profil à un serveur.")} className="flex items-center gap-2 rounded-full bg-[#2b2442] px-4 py-2.5 text-[10px] font-extrabold text-[#d2c5ff]"><Icon name="share" size={14}/> Partager le profil</button><button onClick={()=>setModal("profile")} className="rounded-full border border-[#3b4554] px-4 py-2.5 text-[10px] font-bold text-[#b8c3d3]">Modifier mes informations</button></div>
                <p className="mt-3 text-[9px] leading-4 text-[#77859a]">Les publications et relations affichées sont synchronisées avec les données publiques de SOCIALITY.</p>
              </div>
            </section>
            <section className="sociality-creator-space mb-5 overflow-hidden rounded-[24px] border border-white/10 bg-[linear-gradient(125deg,rgba(32,38,52,.94),rgba(20,25,35,.98))] p-5 shadow-[0_16px_45px_rgba(0,0,0,.28)]">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.22em] text-[#a78bfa]">SOCIALITY · CREATOR SPACE</p><h3 className="mt-1 text-lg font-black text-[#f0f2f7]">Ton studio de création</h3><p className="mt-1 text-xs text-[#98a5b8]">Gère tes contenus et suis ton activité.</p></div><span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#a78bfa]/25 bg-[#a78bfa]/10 text-[#c9b7ff] shadow-[0_0_22px_rgba(167,139,250,.14)]"><Icon name="spark" size={21}/></span></div>
              <div className="mt-4 grid grid-cols-3 gap-2"><div className="rounded-2xl border border-white/5 bg-black/20 p-3"><b className="text-lg text-white">{posts.filter((post) => post.own).length}</b><p className="mt-0.5 text-[9px] text-[#8f9bad]">Publications</p></div><div className="rounded-2xl border border-white/5 bg-black/20 p-3"><b className="text-lg text-white">{posts.filter((post) => post.own).reduce((sum, post) => sum + (post.likes || 0), 0)}</b><p className="mt-0.5 text-[9px] text-[#8f9bad]">J'aime reçus*</p></div><div className="rounded-2xl border border-white/5 bg-black/20 p-3"><b className="text-lg text-white">{getAccountFollowing(profile).length}</b><p className="mt-0.5 text-[9px] text-[#8f9bad]">Abonnements</p></div></div>
              <button onClick={openCreate} className="mt-4 flex items-center gap-2 rounded-full border border-[#a78bfa]/35 bg-[#a78bfa]/12 px-4 py-2.5 text-xs font-extrabold text-[#d1c4ff] transition hover:bg-[#a78bfa]/20"><Icon name="plus" size={15}/> Créer du contenu</button>
              <p className="mt-2 text-[9px] text-[#768398]">*Statistiques calculées à partir des contenus actuellement chargés depuis SOCIALITY.</p>
            </section>
            <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 text-sm font-extrabold"><Icon name="grid" size={17} className="text-[#a78bfa]"/> Ton espace</h2><button onClick={() => goTo("Centre")} className="text-[11px] font-bold text-[#a78bfa]">Ouvrir le centre</button></div><div className="sociality-profile-tabs mb-4 flex gap-2 overflow-x-auto">{["Publications","Enregistrés","Republications","Photos identifiées","Stories à la une"].map((tab)=><button key={tab} onClick={()=>setProfileTabs(tab)} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-bold ${profileTabs===tab ? "bg-[#2b2442] text-[#d2c5ff]" : "bg-[#171c26] text-[#94a1b4]"}`}>{tab}</button>)}</div>{profileTabs === "Stories à la une" && <div className="mb-4 flex gap-3 overflow-x-auto">{highlights.map((item)=><button key={item.id} onClick={()=>{void openStory(item.story);}} className="w-20 shrink-0 text-center">{item.story?.media?<img src={item.story.media} alt="" className="mx-auto h-14 w-14 rounded-full border-2 border-[#a78bfa] object-cover"/>:<span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#a78bfa] bg-[#2b2442] text-[#c9b7ff]">✦</span>}<span className="mt-1 block truncate text-[9px]">{item.title}</span></button>)}</div>}
            {(profileTabs === "Enregistrés" ? posts.filter((post)=>saved[post.id]) : profileTabs === "Republications" ? posts.filter((post)=>post.repostOf) : profileTabs === "Photos identifiées" ? posts.filter((post)=>(post.mentions||[]).includes(profile.handle)) : visiblePosts).length ? <div className="grid grid-cols-3 gap-1.5 sm:gap-2">{(profileTabs === "Enregistrés" ? posts.filter((post)=>saved[post.id]) : profileTabs === "Republications" ? posts.filter((post)=>post.repostOf) : profileTabs === "Photos identifiées" ? posts.filter((post)=>(post.mentions||[]).includes(profile.handle)) : visiblePosts).map((post) => <button key={post.id} onClick={() => { setSearch(""); setPage("Accueil"); }} className="group relative aspect-square overflow-hidden rounded-xl bg-[#343b48]">{post.image && post.mediaType !== "video" ? <img src={post.image} alt="Publication" className="h-full w-full object-cover transition group-hover:scale-105"/> : <div className="flex h-full items-center justify-center p-3 text-center text-xs text-[#bbc3d0]">{post.mediaType === "video" ? <Icon name="play" size={23}/> : post.text}</div>}<span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100"><Icon name="heart" size={19}/><b className="ml-1 text-xs">{wellbeingSettings.hideLikeCounts ? "♥" : post.likes}</b></span></button>)}</div> : <div className="rounded-[20px] border border-dashed border-[#3a4250] bg-[#171c26] p-8 text-center"><p className="text-sm font-semibold">Tes premières publications apparaîtront ici.</p><button onClick={openCreate} className="mt-3 rounded-full bg-[#a78bfa] px-4 py-2 text-xs font-bold text-white">Créer une publication</button></div>}
          </>}

          {page === "Enregistrés" && <><SectionTitle eyebrow="COLLECTION PERSONNELLE · SOCIALITY" title="Mes favoris" subtitle="Toutes les publications que tu as choisi de garder, réunies dans leur propre espace."/><div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-[var(--adaptive-border)] bg-[var(--adaptive-surface)] px-4 py-3"><div><p className="text-[10px] font-black uppercase tracking-[.14em] text-[var(--adaptive-muted)]">Ta collection</p><p className="mt-1 text-sm font-extrabold text-[var(--adaptive-ink)]">{visiblePosts.length} publication(s) enregistrée(s)</p></div><button onClick={() => goTo("Découvrir")} className="rounded-full border border-[var(--adaptive-border)] bg-[var(--adaptive-raised)] px-3.5 py-2 text-[10px] font-bold text-[var(--adaptive-ink)]">Découvrir du contenu <Icon name="arrow" size={12} className="ml-1 inline"/></button></div>{visiblePosts.length === 0 && <div className="rounded-[22px] border border-dashed border-[#3a4250] bg-[#171c26] p-10 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2b2442] text-[#a78bfa]"><Icon name="bookmark" size={22}/></span><p className="mt-4 font-extrabold">Aucun favori pour le moment</p><p className="mt-1 text-sm text-[#9eabbd]">Enregistre une publication pour la retrouver ici.</p><button onClick={() => goTo("Accueil")} className="mt-4 rounded-full bg-[#a78bfa] px-4 py-2.5 text-xs font-bold text-white">Retour au fil</button></div>}</>}

          {(page === "Accueil" || page === "Enregistrés") && <div className="space-y-4">{visiblePosts.map((post) => { const firstMedia = post.mediaItems?.[0] || null; const primaryPostMedia = firstMedia?.compatibleUrl || post.image || firstMedia?.url || ""; return <article key={post.id} data-post-media={post.mediaType === "video" ? "video" : "standard"} className={`sociality-feed-post overflow-hidden rounded-[23px] border border-[#343b48] bg-[#171c26] shadow-[0_3px_18px_rgba(32,26,50,.025)] transition hover:border-[#343a49] ${post.mediaType === "video" ? "sociality-video-post" : ""}`}>
            {page === "Enregistrés" && <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[.025] px-4 py-2.5 sm:px-5"><span className="text-[9px] font-black uppercase tracking-[.13em] text-[#9daabc]">Dans tes favoris</span><button type="button" onClick={() => { setProfilePostDetail(post); setModal("profile-post"); }} className="rounded-full border border-white/10 px-3 py-1.5 text-[9px] font-bold text-[#d7ccff] transition hover:bg-white/10">Ouvrir la publication d'origine <Icon name="arrow" size={11} className="ml-1 inline"/></button></div>}
            <div className="flex items-center gap-3 px-4 pb-3 pt-4 sm:px-5 sm:pt-5"><button type="button" onClick={()=>openAccount(post.author)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><Avatar person={post.author} size="h-10 w-10"/><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-extrabold">{post.author.nickname || post.author.name}</span><IdentityBadgeList identity={post.author} compact/><IdentityTypePill accountType={post.author?.accountType}/>{post.author.verified && !(post.author?.verificationStatus === "verified" || post.author?.identityBadges?.includes("verified")) && <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#a78bfa] text-white"><Icon name="check" size={10}/></span>}<span className="text-[10px] text-[#9ba8ba]">· {post.time}</span></span><span className="mt-0.5 block text-[10px] text-[#a2adbf]">{post.author.handle} <span className="mx-1">·</span><span className="font-bold text-[#a78bfa]">{post.category}</span></span></span></button>{!post.own && String(post.author?.id || "") !== String(profile?.id || "") && <button type="button" className={`sociality-post-follow ${isFollowingAccount(post.author) ? "is-following" : ""}`} onClick={(event) => { event.stopPropagation(); void toggleFollow(post.author); }}>{isFollowRequestPending(post.author) ? "Demandée" : isFollowingAccount(post.author) ? "Abonné" : "Suivre"}</button>}<div className="relative"><button onClick={() => setOpenPostMenu((current) => current === post.id ? null : post.id)} className="flex h-9 w-9 items-center justify-center rounded-xl text-[#9eabbd] transition hover:bg-[#202631]" aria-label="Plus d'options"><Icon name="more" size={20}/></button>{openPostMenu === post.id && <div className="absolute right-0 top-10 z-30 w-[210px] rounded-2xl border border-[#343b48] bg-[#171c26] p-1.5 shadow-[0_14px_40px_rgba(30,24,48,.16)]"><button onClick={() => { setAlgoFocus({ category: post.category, followed: !!following[post.author?.name] }); setShowAlgoInfo(true); setOpenPostMenu(null); }} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#bac2d0] hover:bg-[#252333]">Pourquoi cette publication ?</button><button onClick={() => showLessFromTopic(post)} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#bac2d0] hover:bg-[#252333]">Voir moins de « {post.category} »</button><button onClick={() => hidePostFromFeed(post)} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#bac2d0] hover:bg-[#252333]">Masquer cette publication</button><button onClick={() => repostPost(post)} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#bac2d0] hover:bg-[#252333]">Republication</button>{isOwnedServerPost(post) && post.serverBacked && post.mediaType === "video" && <><div className="my-1 border-t border-white/10"/><button onClick={() => void requestAlgoVideoEnhancement(post,"standard")} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#d8cbff] hover:bg-[#252333]">✦ ALGO · Améliorer ma vidéo</button>{(String(profile.subscriptionTier||"free").toLowerCase() !== "free" || ["admin","semi_admin","semi-admin","super_admin","super-admin"].includes(String(profile.role||"").toLowerCase())) && <button onClick={() => void requestAlgoVideoEnhancement(post,"premium")} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#e9d9a8] hover:bg-[#252333]">✦ ALGO Pro · Amélioration avancée</button>}</>}{isOwnedServerPost(post) && post.serverBacked && post.mediaType === "video" && <><div className="my-1 border-t border-white/10"/><button onClick={() => void updatePostDownloadPermissions(post, { downloadAllowed: !post.downloadAllowed, premiumNoWatermarkAllowed: post.downloadAllowed ? false : post.premiumNoWatermarkAllowed })} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#bac2d0] hover:bg-[#252333]">{post.downloadAllowed ? "Désactiver les téléchargements" : "Autoriser les téléchargements"}</button>{(String(profile.subscriptionTier||"free").toLowerCase() !== "free" || ["admin","semi_admin","semi-admin","super_admin","super-admin"].includes(String(profile.role||"").toLowerCase())) && <button onClick={() => void updatePostDownloadPermissions(post, { downloadAllowed: true, premiumNoWatermarkAllowed: !post.premiumNoWatermarkAllowed })} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#e9d9a8] hover:bg-[#252333]">{post.premiumNoWatermarkAllowed ? "Désactiver l'export Premium sans filigrane" : "Autoriser l'export Premium sans filigrane"}</button>}</>}{!isOwnedServerPost(post) && post.serverBacked && post.mediaType === "video" && post.downloadAllowed && <button onClick={() => { setOpenPostMenu(null); void downloadPostVideo(post); }} disabled={exportingPostId === String(post.id)} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#d8cbff] hover:bg-[#252333] disabled:opacity-50">{exportingPostId === String(post.id) ? "Préparation de l'export…" : "Télécharger avec filigrane SOCIALITY"}</button>}<button onClick={() => reportPost(post)} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#ff9ab1] hover:bg-[#3a2632]">Signaler</button>{!isOwnedServerPost(post) && <><button onClick={() => { const name = post.author?.name || "Membre"; setBlockedUsers((current)=>current.includes(name)?current:[...current,name]); setOpenPostMenu(null); notify(`${name} a été bloqué sur cet appareil.`); }}>Bloquer {post.author?.name}</button><button onClick={() => { const name = post.author?.name || "Membre"; setRestrictedUsers((current)=>current.includes(name)?current:[...current,name]); setOpenPostMenu(null); notify(`${name} est restreint localement.`); }}>Restreindre {post.author?.name}</button></>}{isOwnedServerPost(post) && <>{(post.mediaItems || []).filter((media) => String(media.kind || "").toLowerCase() === "image" || String(media.mimeType || media.type || "").toLowerCase().startsWith("image/")).map((media, index) => <button key={`photo-edit-${post.id}-${media.id}`} type="button" onClick={() => openPhotoEditor(post, media)} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#d8cbff] hover:bg-[#252333]">✦ Retoucher la photo{(post.mediaItems || []).filter((item) => String(item.kind || "").toLowerCase() === "image" || String(item.mimeType || item.type || "").toLowerCase().startsWith("image/")).length > 1 ? ` ${index + 1}` : ""}</button>)}<button onClick={() => beginEditPost(post)} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#bac2d0] hover:bg-[#252333]">Modifier</button><button type="button" onClick={() => void deletePost(post)} disabled={!!deletingPostIds[String(post.id).replace(/^post-/, "")]} className="w-full rounded-xl px-3 py-2.5 text-left text-[11px] font-semibold text-[#ff809f] hover:bg-[#3a2632] disabled:cursor-wait disabled:opacity-45">{deletingPostIds[String(post.id).replace(/^post-/, "")] ? "Suppression…" : "Supprimer publication et médias"}</button></>}</div>}</div></div>
            {primaryPostMedia && (post.mediaType === "video" ? <div className="sociality-post-video-wrap" onDoubleClick={(event) => handleFeedDoubleTap(event, post)}><SocialityFeedVideo key={`${post.id}-video-player`} src={primaryPostMedia} fallbackSrc={firstMedia?.originalUrl || ""} title={`Vidéo publiée par ${post.author?.nickname || post.author?.name || "un membre"}`} filter={post.mediaFilter || "none"}/>{feedLikeBurst === String(post.id) && <span className="sociality-like-burst" aria-hidden="true"><Icon name="heart" size={78} className="fill-current"/></span>}</div> : <div className="sociality-instagram-media" onDoubleClick={(event) => handleFeedDoubleTap(event, post)}><img src={primaryPostMedia} alt={`Publication de ${post.author?.name || "un membre"}`} loading="lazy" style={{ filter: post.mediaFilter || "none" }} className="max-h-[720px] w-full object-cover"/>{feedLikeBurst === String(post.id) && <span className="sociality-like-burst" aria-hidden="true"><Icon name="heart" size={78} className="fill-current"/></span>}</div>)}
            {(post.mediaItems || []).length > 1 && <div className="mt-2 flex gap-2 overflow-x-auto px-3 sm:px-4">{post.mediaItems.slice(1).map((media,index) => <div key={`${post.id}-${index}`} className="w-28 shrink-0 overflow-hidden rounded-xl bg-[#222934]">{media.type?.startsWith("video/") ? <video src={media.url} muted playsInline preload="metadata" className="h-24 w-full object-cover"/> : <img src={media.url} alt="Média supplémentaire" className="h-24 w-full object-cover"/>}</div>)}</div>}
            {post.poll && <div className="mx-4 my-3 rounded-2xl border border-[#343b48] bg-[#131923] p-3 sm:mx-5"><p className="mb-2 text-xs font-extrabold">{post.poll.question}</p>{post.poll.options.map((option) => { const votes = Object.values(post.poll.votes || {}).reduce((sum,n) => sum+n,0); const count = (post.poll.votes || {})[option] || 0; return <button key={option} disabled={post.poll.voted} onClick={() => votePoll(post.id,option)} className="relative mb-1.5 flex w-full items-center justify-between overflow-hidden rounded-xl border border-[#394152] px-3 py-2 text-left text-[11px] font-bold"><span className="absolute inset-y-0 left-0 bg-[#a78bfa]/15" style={{width: `${votes ? (count/votes)*100 : 0}%`}}/><span className="relative">{option}</span><span className="relative text-[#9ba8ba]">{count}</span></button>; })}<p className="mt-1 text-[9px] text-[#8290a4]">{Object.values(post.poll.votes || {}).reduce((sum,n) => sum+n,0)} vote(s) · {post.poll.voted ? "Ton vote est enregistré" : "Choisis une réponse"}</p></div>}
            {post.repostOf && <p className="px-4 pb-2 text-[10px] text-[#8f9bad]">↻ Partagé à partir de {post.repostOf}</p>}
            <div className="sociality-post-actions flex items-center justify-between gap-2 px-4 pb-1 pt-3 sm:px-5"><div className="flex items-center gap-4 sm:gap-5"><button type="button" onClick={() => void toggleLike(post)} className={`sociality-post-action ${((liked[post.id] ?? post.likedByMe) ? "is-liked" : "")}`} aria-label="Aimer" title="J’aime"><Icon name="heart" size={24} className={(liked[post.id] ?? post.likedByMe) ? "fill-current" : ""}/></button><button type="button" onClick={() => { const opening = !commentsOpen[post.id]; setCommentsOpen((current) => ({ ...current, [post.id]: opening })); if (opening) loadPostComments(post.id); }} className="sociality-post-action" aria-label="Commentaires" title="Commenter"><Icon name="comment" size={23}/></button><button type="button" onClick={() => sharePost(post)} className="sociality-post-action" aria-label="Partager" title="Partager"><Icon name="send" size={22}/></button></div><button type="button" onClick={() => void toggleSave(post)} className={`sociality-post-action ${saved[post.id] ? "is-saved" : ""}`} aria-label={saved[post.id] ? "Retirer des favoris" : "Ajouter aux favoris"} title={saved[post.id] ? "Retirer des favoris" : "Enregistrer"}><Icon name="bookmark" size={23} className={saved[post.id] ? "fill-current" : ""}/></button></div>
            <div className="sociality-post-caption px-4 pb-3 sm:px-5">
              {!wellbeingSettings.hideLikeCounts && <p className="sociality-post-like-count">{formatCount(post.likes || 0)} J’aime</p>}
              {post.text && <p className="text-[13px] leading-[1.65]"><b className="mr-1 font-extrabold text-[var(--adaptive-ink)]">{post.author?.nickname || post.author?.name || "Membre"}</b>{post.text}</p>}
              {post.location && <p className="mt-1.5 text-[10px] text-[var(--adaptive-muted)]">⌖ {post.location} · {post.audience || "Public"}</p>}
              {((post.tags || []).length > 0 || (post.mentions || []).length > 0) && <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1">{(post.tags || []).map((tag) => <button key={tag} onClick={() => { setSearch(tag); setPage("Accueil"); }} className="text-[10px] font-bold text-[#aeb5c1]">#{tag}</button>)}{(post.mentions || []).map((mention) => <button key={mention} onClick={() => { setSearch(mention.replace(/^@/,"")); setPage("Accueil"); }} className="text-[10px] font-bold text-[#aeb5c1]">{mention}</button>)}</div>}
            </div>
            <div className="px-4 pb-3 sm:px-5"><button onClick={() => { setAlgoFocus({ category: post.category, followed: !!following[post.author?.name] }); setShowAlgoInfo(true); }} className="text-[10px] font-semibold text-[#8e98a5] transition hover:text-[#d6dbe2]">Pourquoi ce contenu ?</button></div>
            {commentsOpen[post.id] && <div className="border-t border-[#303743] bg-[#141923] p-4 sm:px-5">{commentsLoading[post.id] && <p className="py-3 text-center text-[10px] text-[#aab5c5]">Chargement des commentaires…</p>}{!commentsLoading[post.id] && !(comments[post.id] || []).length && <p className="py-3 text-center text-[10px] text-[#aab5c5]">Aucun commentaire pour le moment.</p>}{(comments[post.id] || []).map((comment) => <div key={comment.id} className="mb-2 rounded-xl bg-[#1a202b] p-2.5"><div className="flex items-start gap-2"><p className="min-w-0 flex-1 text-xs leading-5"><b>{comment.author} :</b> {comment.text}</p>{comment.serverBacked && <button type="button" onClick={()=>void reportComment(comment)} aria-label="Signaler ce commentaire" className="shrink-0 rounded-lg px-2 py-1 text-[9px] font-bold text-rose-200/75 hover:bg-rose-300/10">Signaler</button>}</div>{(comment.replies || []).map((reply) => <p key={reply.id} className="ml-4 mt-1 text-[10px] text-[#aab5c5]">↳ <b>{reply.author} :</b> {reply.text}</p>)}</div>)}<form onSubmit={(event) => { event.preventDefault(); publishComment(post); }} className="mt-2 flex gap-2"><input value={commentDraft[post.id] || ""} onChange={(event) => setCommentDraft((current) => ({ ...current, [post.id]: event.target.value }))} placeholder="Écris un commentaire..." className="min-w-0 flex-1 rounded-full bg-[#171c26] px-4 py-2.5 text-xs outline-none ring-1 ring-[#343b48] focus:ring-2 focus:ring-violet-100"/><button type="submit" className="rounded-full bg-[#a78bfa] px-4 text-[10px] font-extrabold text-white">Envoyer</button></form></div>}
          </article>; })}{visiblePosts.length === 0 && <div className="rounded-[22px] border border-dashed border-[#3a4250] bg-[#171c26] p-10 text-center"><p className="font-extrabold">Aucune publication à afficher.</p><p className="mt-1 text-xs text-[#9eabbd]">Essaie un autre filtre ou reviens dans le fil principal.</p><button onClick={() => { setCategory("Tout"); setFeedTab("Pour toi"); goTo("Accueil"); }} className="mt-4 rounded-full bg-[#a78bfa] px-4 py-2.5 text-xs font-bold text-white">Retour au fil</button></div>}{page === "Accueil" && postsNextCursor && <div className="flex justify-center py-2"><button type="button" onClick={() => void loadMoreServerPosts()} disabled={postsLoadingMore} className="rounded-full border border-[#343b48] bg-[#171c26] px-5 py-2.5 text-[10px] font-extrabold text-[#c5cbd7] disabled:opacity-60">{postsLoadingMore ? "Chargement…" : "Charger plus de publications"}</button></div>}</div>}
        </main>

      </div>

      {/* SOCIALITY floating navigation — soft smoked glass */}
      <nav aria-label="Navigation principale" style={{ "--nav-glass-opacity": String(navGlassOpacity / 100), "--nav-glass-strength": `${navGlassOpacity}%`, "--nav-glass-blur": `${navGlassBlur}px` }} className="sociality-dock sociality-dock-v17 fixed bottom-[max(10px,env(safe-area-inset-bottom))] left-1/2 z-40 w-[min(510px,calc(100%-32px))] rounded-full border border-white/[.18] bg-[linear-gradient(135deg,rgba(150,154,164,.24),rgba(95,99,109,.18))] px-3 py-2 text-white shadow-[0_14px_42px_rgba(0,0,0,.28),inset_0_1px_0_rgba(255,255,255,.16)] backdrop-blur-[32px] sm:bottom-5 sm:w-[min(580px,calc(100%-40px))] sm:px-4">
        <div className="grid grid-cols-[1fr_1fr_72px_1fr_1fr] items-center gap-1">
          {navItems.slice(0,2).map((item) => { const active = page === item.label; return <button key={item.label} onClick={() => goTo(item.label)} aria-current={active ? "page" : undefined} title={item.label} className={`sociality-desktop-dock-item group flex min-w-0 flex-col items-center justify-center gap-1 rounded-full px-1 py-2 transition duration-200 ${active?"bg-white/[.15] text-white":"text-white/55 hover:bg-white/[.08] hover:text-white"}`}><span className={`flex h-8 w-9 items-center justify-center rounded-full transition ${active?"text-white drop-shadow-[0_0_9px_rgba(255,255,255,.3)]":"group-hover:scale-110"}`}><Icon name={item.icon} size={20}/></span><span className="max-w-full truncate text-[9px] font-semibold tracking-wide">{item.label}</span></button>; })}
          {mobileDockItems.slice(0,2).map((item) => { const active = page === item.label; return <button key={`mobile-${item.label}`} type="button" onClick={() => goTo(item.label)} aria-current={active ? "page" : undefined} title={item.label} className={`sociality-mobile-dock-item group flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 transition duration-200 ${active ? "bg-white/[.13] text-white" : "text-white/58 hover:bg-white/[.07] hover:text-white"}`}><span className={`flex h-8 w-9 items-center justify-center rounded-full ${active ? "text-white" : "group-hover:scale-105"}`}><Icon name={item.icon} size={20}/></span><span className="max-w-full truncate text-[9px] font-semibold tracking-wide">{item.label}</span></button>; })}
          <div className="relative -mt-5 mx-auto flex flex-col items-center">
            <button onClick={openCreateHub} aria-label="Créer" title="Créer" className="sociality-create-button group relative flex h-[58px] w-[58px] items-center justify-center rounded-full text-white transition duration-200 active:scale-95">
              <span className="sociality-create-plus flex items-center justify-center" aria-hidden="true"><Icon name="plus" size={27}/></span>
            </button>
          </div>
          {navItems.slice(2).map((item) => { const active = page === item.label; return <button key={item.label} onClick={() => goTo(item.label)} aria-current={active ? "page" : undefined} title={item.label} className={`sociality-desktop-dock-item group flex min-w-0 flex-col items-center justify-center gap-1 rounded-full px-1 py-2 transition duration-200 ${active?"bg-white/[.15] text-white":"text-white/55 hover:bg-white/[.08] hover:text-white"}`}><span className={`relative flex h-8 w-9 items-center justify-center rounded-full transition ${active?"text-white drop-shadow-[0_0_9px_rgba(255,255,255,.3)]":"group-hover:scale-110"}`}>{item.label === "Profil" ? <Avatar person={profile} size="h-[24px] w-[24px]" ring={active}/> : <Icon name={item.icon} size={20}/ >}{item.label === "Messages" && totalUnread > 0 && <span className="absolute -right-1 -top-1 flex h-[15px] min-w-[15px] items-center justify-center rounded-full border border-[#55575d] bg-white px-1 text-[8px] font-black text-black">{totalUnread>9?"9+":totalUnread}</span>}</span><span className="max-w-full truncate text-[9px] font-semibold tracking-wide">{item.label}</span></button>; })}
          {mobileDockItems.slice(2).map((item) => { const active = item.action === "notifications" ? notificationsOpen : page === item.label; const activate = () => item.action === "notifications" ? (setProfileMenuOpen(false), setUniverseMenuOpen(false), setNotificationsOpen((value) => !value)) : goTo(item.label); return <button key={`mobile-${item.label}`} type="button" onClick={activate} aria-current={active && item.action !== "notifications" ? "page" : undefined} aria-expanded={item.action === "notifications" ? notificationsOpen : undefined} title={item.label} className={`sociality-mobile-dock-item group flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 transition duration-200 ${active ? "bg-white/[.13] text-white" : "text-white/58 hover:bg-white/[.07] hover:text-white"}`}><span className="relative flex h-8 w-9 items-center justify-center rounded-full">{item.label === "Profil" ? <Avatar person={profile} size="h-[24px] w-[24px]" ring={active}/> : <Icon name={item.icon} size={20}/>}</span><span className="max-w-full truncate text-[9px] font-semibold tracking-wide">{item.label}</span></button>; })}
        </div>
      </nav>
      {/* ALGO — conversational discovery and recommendation center */}
      {page !== "Réels" && showAlgoInfo && <>
        <button aria-label="Fermer ALGO" onClick={() => setShowAlgoInfo(false)} className="fixed inset-0 z-[57] cursor-default bg-[#080810]/55 backdrop-blur-md" />
        <section className="sociality-algo-panel sociality-algo-workbench fixed inset-2 z-[58] flex overflow-hidden rounded-[28px] border border-white/15 bg-[#10121d] text-white shadow-[0_30px_110px_rgba(0,0,0,.62)] sm:inset-4 xl:inset-6" data-face-motion={algoFaceMotion} data-face-enabled={algoFaceEnabled ? "true" : "false"}>
          <aside className="sociality-algo-sidebar hidden w-[218px] shrink-0 flex-col border-r border-white/[.07] bg-[#0c0e18] p-4 md:flex">
            <div className="mb-7 flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[.06]"><img src="/sociality-mark.png" alt="SOCIALITY" className="h-6 w-6 object-contain"/></span><span><b className="block text-sm font-black tracking-tight">ALGO</b><small className="text-[8px] font-black uppercase tracking-[.2em] text-white/35">Social core</small></span></div>
            <button onClick={()=>void startNewAlgoThread()} className="mb-5 flex items-center justify-center gap-2 rounded-xl bg-[#a78bfa] px-3 py-3 text-[10px] font-black text-white shadow-[0_7px_22px_rgba(167,139,250,.2)] transition hover:bg-[#9276ec]"><Icon name="plus" size={15}/> Nouvelle discussion</button>
            <p className="mb-2 px-2 text-[8px] font-black uppercase tracking-[.18em] text-white/30">Espace ALGO</p>
            <nav className="space-y-1">{[{label:"Accueil",icon:"home",action:()=>{setAlgoInput("");setAlgoFaceExpression("happy");}},{label:"Explorer",icon:"explore",action:()=>{setAlgoInput("Trouve des vidéos sur ");setAlgoFaceExpression("writing");}},{label:"Bibliothèque",icon:"bookmark",action:()=>{setShowAlgoInfo(false);goTo("Collections");}},{label:"Préférences",icon:"sliders",action:()=>setShowAlgoTuning((value)=>!value)}].map((item,index)=><button key={item.label} onClick={item.action} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[10px] font-bold transition ${index===0?"bg-white/[.09] text-white":"text-white/50 hover:bg-white/[.06] hover:text-white"}`}><Icon name={item.icon} size={16}/>{item.label}</button>)}</nav>
            <div className="mt-7"><p className="mb-2 px-2 text-[8px] font-black uppercase tracking-[.18em] text-white/30">Raccourcis</p>{["Trouve des vidéos de football","Montre-moi des créateurs","Plus de technologie"].map((item)=><button key={item} onClick={()=>{setAlgoInput(item);setAlgoFaceExpression("writing");}} className="block w-full truncate rounded-lg px-2 py-2 text-left text-[9px] text-white/42 transition hover:bg-white/[.05] hover:text-white/75">{item}</button>)}</div>
            <div className="mt-auto rounded-2xl border border-white/[.08] bg-white/[.035] p-3"><div className="flex items-center gap-2"><AlgoFace expression={algoFaceMood} color={ledColor} enabled={ledEnabled&&algoFaceEnabled} motion={algoFaceMotion} tone={resolvedTheme} className="h-8 w-8"/><span><b className="block text-[9px]">ALGO actif</b><small className="text-[8px] text-emerald-200/70">{algoProviderStatus?.provider === "qwen" ? (algoProviderStatus.configured ? (algoQwenConsent ? `Qwen · ${algoProviderStatus.modelVersion || "actif"}` : "Qwen prêt · accord requis") : "Qwen à configurer") : algoProviderStatus?.provider === "native" ? "Moteur neuronal privé" : "ALGO Core"}</small></span></div><p className="mt-2 text-[8px] leading-4 text-white/35">{algoProviderStatus?.provider === "qwen" ? (algoProviderStatus.configured ? (algoQwenConsent ? (algoProviderStatus.memoriesSharedWithProvider ? "Qwen répond avec ton accord ; les souvenirs approuvés sont partagés selon la configuration serveur." : "Qwen génère tes réponses avec ton accord. Les souvenirs personnels sont exclus.") : "Qwen est disponible mais n'est pas autorisé pour ce compte ; ALGO reste local.") : (algoProviderStatus.notice || "Configuration Qwen incomplète.")) : "Il combine intentions, contexte SOCIALITY et connaissances disponibles."}</p></div>
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <header className="sociality-algo-topbar flex items-center gap-3 border-b border-white/[.08] px-4 py-3 sm:px-6">
              <div className="sociality-algo-avatar relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/[.08] shadow-[0_0_25px_rgba(167,139,250,.18)]"><AlgoFace expression={algoFaceMood} color={ledColor} enabled={ledEnabled&&algoFaceEnabled} motion={algoFaceMotion} tone={resolvedTheme} className="h-8 w-8"/><span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#1b1b2a] bg-[#8ef0c5]"/></div>
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-black tracking-tight">ALGO</h2><span className="rounded-full border border-white/15 bg-white/[.06] px-2 py-0.5 text-[7px] font-black uppercase tracking-[.15em] text-white/55">Iassistanterithmique</span></div><p className="mt-0.5 truncate text-[9px] text-white/45">Ton assistant et ton algorithme de découverte SOCIALITY.</p></div>
              <span className={`hidden rounded-full border px-3 py-1.5 text-[8px] font-bold sm:inline-flex ${algoCloudStatus === "synced" ? "border-emerald-300/15 bg-emerald-300/[.06] text-emerald-100/75" : algoCloudStatus === "loading" ? "border-amber-300/15 bg-amber-300/[.06] text-amber-100/75" : "border-white/10 bg-white/[.04] text-white/55"}`}>{algoCloudStatus === "synced" ? "● Mémoire Neon" : algoCloudStatus === "loading" ? "● Synchronisation" : "● Mode local"}</span>
              <button onClick={() => setShowAlgoInfo(false)} className="sociality-algo-back flex h-10 shrink-0 items-center gap-2 justify-center rounded-xl border border-white/15 bg-white/[.06] px-3 text-white/85 transition hover:bg-white/10 hover:text-white" aria-label="Retour à SOCIALITY" title="Retour à SOCIALITY"><Icon name="back" size={18}/><span className="text-[10px] font-bold">Retour</span></button>
            </header>

            <nav className="sociality-algo-v44-tabs flex shrink-0 flex-wrap items-center gap-1 border-b border-white/[.07] bg-[#0e111c] px-3 py-2 sm:px-5" aria-label="Espaces ALGO">
              {[{id:"chat",label:"Discussion",icon:"message"},{id:"brain",label:"ALGO Brain",icon:"spark"},{id:"personality",label:"Personnalité",icon:"sliders"},...(String(profile.role || "").toLowerCase().replace(/[\s-]+/g,"_") === "super_admin" ? [{id:"lab",label:"ALGO Lab",icon:"settings"}] : [])].map((tab)=><button key={tab.id} type="button" onClick={()=>setAlgoPanelTab(tab.id)} aria-pressed={algoPanelTab===tab.id} className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-[9px] font-extrabold transition ${algoPanelTab===tab.id?"bg-violet-400/15 text-violet-100 shadow-[inset_0_0_0_1px_rgba(167,139,250,.18)]":"text-white/45 hover:bg-white/[.05] hover:text-white/80"}`}><Icon name={tab.icon} size={13}/>{tab.label}</button>)}
              <span className="ml-auto hidden text-[8px] font-bold uppercase tracking-[.13em] text-white/40 sm:block">{algoProviderStatus?.provider === "qwen" ? (algoProviderStatus.configured ? (algoQwenConsent ? `QWEN · ${algoProviderStatus.modelVersion || "ACTIF"}` : "QWEN · OPT-IN REQUIS") : "QWEN · À CONFIGURER") : algoProviderStatus?.provider === "native" ? "MOTEUR PRIVÉ" : "ALGO CORE · LOCAL"}</span>
            </nav>

            <div className="sociality-algo-main min-h-0 flex-1" style={{display:algoPanelTab==="chat"?"grid":"none"}}>
              <div className="sociality-algo-chat-column flex min-h-0 min-w-0 flex-col">
                <div className="flex items-center justify-between border-b border-white/[.06] px-4 py-2.5 sm:px-6"><div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300"/><span className="text-[9px] font-bold text-white/50">Prêt à t'aider · SOCIALITY</span></div><button onClick={()=>void startNewAlgoThread()} className="text-[9px] font-bold text-white/45 transition hover:text-white">Nouvelle discussion</button></div>
                <div className="sociality-algo-history min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6" style={{overscrollBehavior:"contain"}}>
                  <div className="sociality-algo-welcome mb-4"><p className="text-[8px] font-black uppercase tracking-[.2em] text-[#bca8ff]">SOCIALITY · PERSONAL ASSISTANT</p><h3 className="mt-2 text-xl font-black tracking-[-.04em] sm:text-2xl">Que veux-tu explorer aujourd’hui ?</h3><p className="mt-1 max-w-xl text-[10px] leading-5 text-white/42">Découvre des contenus, affine ton fil ou retrouve rapidement les espaces de ton univers.</p></div>
                  {algoMessages.map((message)=><div key={message.id} className={`flex ${message.role==="user"?"justify-end":"justify-start"}`}><div className={`max-w-[min(760px,92%)] ${message.role==="user"?"rounded-[20px] rounded-br-md bg-[#7662c6] px-4 py-3 text-white":"rounded-[20px] rounded-bl-md border border-white/[.08] bg-[#171a27] px-4 py-3 text-[#e4e6ef] shadow-[0_4px_18px_rgba(0,0,0,.12)]"}`}><p className="whitespace-pre-line text-[11px] leading-[1.7]">{message.text}</p>{message.sources?.length>0&&<div className="mt-2 flex flex-wrap gap-1.5">{message.sources.map((source)=><span key={`${message.id}-${source.key||source.title}`} className="rounded-full border border-violet-300/15 bg-violet-300/[.06] px-2 py-1 text-[8px] font-semibold text-violet-100/70">Source · {source.title}</span>)}</div>}{message.results?.length>0&&<div className="mt-3 space-y-1.5">{message.results.map((result)=><div key={result.id} className="flex items-center gap-2 rounded-xl border border-white/[.07] bg-black/15 p-2"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[.06] text-[#c1b3ff]"><Icon name={result.kind==="Compte"?"user":result.kind==="Réel"||result.kind==="Jeu / Réel"?"play":result.kind==="Communauté"?"users":"image"} size={15}/></span><span className="min-w-0 flex-1"><b className="block truncate text-[10px]">{result.title}</b><small className="block truncate text-[9px] text-white/40">{result.kind} · {result.subtitle}</small></span><button onClick={()=>openAlgoResult(result)} className="rounded-lg bg-white/[.08] px-3 py-1.5 text-[9px] font-black text-white">Voir</button></div>)}</div>}{message.role==="assistant"&&message.id&&!String(message.id).startsWith("algo-")&&<div className="mt-3 flex items-center gap-2 border-t border-white/[.06] pt-2"><span className="mr-1 text-[8px] text-white/30">Cette réponse t'aide ?</span><button type="button" onClick={()=>void submitAlgoFeedback(message.id,"helpful")} aria-pressed={algoFeedback[message.id]==="helpful"} className={`rounded-full px-2.5 py-1 text-[8px] font-bold ${algoFeedback[message.id]==="helpful"?"bg-emerald-400/15 text-emerald-200":"bg-white/[.06] text-white/45 hover:text-white"}`}>Utile</button><button type="button" onClick={()=>void submitAlgoFeedback(message.id,"not_helpful")} aria-pressed={algoFeedback[message.id]==="not_helpful"} className={`rounded-full px-2.5 py-1 text-[8px] font-bold ${algoFeedback[message.id]==="not_helpful"?"bg-rose-400/15 text-rose-200":"bg-white/[.06] text-white/45 hover:text-white"}`}>À améliorer</button></div>}</div></div>)}
                  {algoIsTyping && <div className="sociality-algo-typing-row flex items-center gap-3" role="status" aria-live="polite"><AlgoFace expression="thinking" color={ledColor} enabled={ledEnabled&&algoFaceEnabled} motion={algoFaceMotion} tone="dark" className="h-8 w-8 shrink-0"/><div className="sociality-algo-typing-bubble"><span>ALGO réfléchit</span><span className="sociality-algo-thinking-dots" aria-hidden="true"><i/><i/><i/></span></div></div>}
                  <div ref={algoEndRef}/>
                  <div className="sociality-algo-insights rounded-2xl border border-white/[.08] bg-[#171a27] p-3"><div className="mb-2 flex items-center justify-between"><span className="text-[9px] font-black text-white/75">TON ALGORITHME</span><span className="text-[8px] font-bold text-white/35">PROFIL LOCAL</span></div><div className="flex flex-wrap gap-1.5">{topInterests.slice(0,4).map(([name,value])=><span key={name} className="rounded-full bg-white/[.06] px-2.5 py-1.5 text-[9px] font-bold text-white/65">{name} · {Math.round(value)}</span>)}{!topInterests.length&&<span className="text-[9px] text-white/40">Tes préférences apparaîtront ici.</span>}</div><button onClick={()=>setShowAlgoTuning((value)=>!value)} className="mt-3 text-[9px] font-extrabold text-[#c7b7ff]">{showAlgoTuning?"Masquer les préférences":"Ajuster mes centres d'intérêt"}</button>{showAlgoTuning&&<div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">{categories.filter((item)=>item!=="Tout").map((topic)=><div key={topic} className="flex items-center justify-between gap-1 rounded-xl bg-black/20 px-2 py-2"><span className="min-w-0 truncate text-[9px] font-bold text-white/70">{topic}</span><div className="flex shrink-0 items-center gap-1"><button aria-label={`Moins de ${topic}`} onClick={()=>{setInterestScores((current)=>({...current,[topic]:Math.max(0,Math.min(12,(current[topic]??1)-1))}));setAlgoPersonalization(true);setAlgoChronological(false);}} className="h-6 w-6 rounded-lg bg-white/10 text-[12px] text-white">−</button><button aria-label={`Plus de ${topic}`} onClick={()=>{setInterestScores((current)=>({...current,[topic]:Math.max(0,Math.min(12,(current[topic]??1)+1.25))}));setAlgoPersonalization(true);setAlgoChronological(false);}} className="h-6 w-6 rounded-lg bg-[#806bd0] text-[12px] font-black text-white">+</button></div></div>)}</div>}
                    <div className="mt-3 flex flex-wrap items-center gap-2"><button onClick={()=>{setAlgoPersonalization((v)=>!v);if(!algoPersonalization)setAlgoChronological(false);else setAlgoChronological(true);}} className={`rounded-full px-3 py-2 text-[8px] font-bold ${algoPersonalization?"bg-violet-300/15 text-violet-100":"bg-white/[.06] text-white/50"}`}>Personnalisation {algoPersonalization?"activée":"désactivée"}</button><button onClick={()=>setAlgoChronological((v)=>!v)} className={`rounded-full px-3 py-2 text-[8px] font-bold ${algoChronological?"bg-violet-300/15 text-violet-100":"bg-white/[.06] text-white/50"}`}>Chronologique {algoChronological?"✓":"○"}</button></div></div>
                </div>
                <div className="sociality-algo-composer border-t border-white/[.08] bg-[#111420] px-3 pb-3 pt-3 sm:px-6 sm:pb-4"><div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">{["Trouve des vidéos de football","Montre-moi des créateurs","Plus de technologie","Crée une collection Mon inspiration","Aide-moi à réviser","Explique simplement une notion","Aide-moi sur mon code"].map((suggestion)=><button key={suggestion} onClick={()=>{setAlgoInput(suggestion);setAlgoFaceExpression("writing");}} className="shrink-0 rounded-full border border-white/[.09] bg-white/[.04] px-3 py-2 text-[8px] font-semibold text-white/55 transition hover:border-white/20 hover:text-white">{suggestion}</button>)}</div><form onSubmit={sendAlgoMessage} className="flex items-end gap-2 rounded-[19px] border border-white/[.12] bg-[#1a1e2c] p-2 transition focus-within:border-[#9983f0] focus-within:shadow-[0_0_0_3px_rgba(153,131,240,.1)]"><textarea maxLength={4000} value={algoInput} onChange={(event)=>{setAlgoInput(event.target.value);setAlgoFaceExpression(event.target.value.trim()?"writing":"idle");}} onKeyDown={(event)=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();sendAlgoMessage(event);}}} rows={1} placeholder="Message à ALGO…" className="max-h-24 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-[11px] text-white outline-none placeholder:text-white/35"/><button type="submit" disabled={!algoInput.trim()||algoIsTyping} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-[#a78bfa] text-white shadow-sm transition hover:bg-[#8b70e5] disabled:cursor-not-allowed disabled:opacity-35" aria-label="Envoyer à ALGO"><Icon name={algoIsTyping ? "spark" : "send"} size={16}/></button></form><p className="mt-2 text-center text-[9px] leading-4 text-white/45">{algoProviderStatus?.provider === "qwen" && algoProviderStatus.configured && algoQwenConsent ? `Qwen actif pour ce compte · le message et jusqu’à 8 messages récents sont transmis à Alibaba Cloud. ${algoProviderStatus?.memoriesSharedWithProvider ? "Les souvenirs approuvés sont aussi partagés par configuration serveur." : "Les souvenirs personnels restent exclus par défaut."}` : algoProviderStatus?.provider === "qwen" && algoProviderStatus.configured ? "Qwen est disponible mais désactivé pour ce compte. Active-le volontairement dans Personnalité ; ALGO reste local tant que tu ne l'autorises pas." : algoProviderStatus?.provider === "qwen" ? (algoProviderStatus.notice || "Qwen doit être configuré côté serveur.") : "ALGO CORE · connaissances SOCIALITY · mémoire Neon si connecté · moteur local de secours."}</p></div>
              </div>
              <aside className="sociality-algo-context hidden w-[280px] shrink-0 flex-col gap-3 border-l border-white/[.07] bg-[#0e111c] p-4 xl:flex"><section className="rounded-2xl border border-white/[.08] bg-white/[.035] p-4"><div className="mb-3 flex items-center justify-between"><b className="text-[9px] font-black uppercase tracking-[.16em] text-white/75">My algorithm</b><Icon name="spark" size={15} className="text-[#c3b2ff]"/></div><p className="text-[9px] leading-4 text-white/40">Les sujets que tu apprécies guident les recommandations de ton fil.</p><div className="mt-4 space-y-3">{topInterests.slice(0,5).map(([name,value])=><div key={name}><div className="mb-1 flex justify-between gap-2 text-[8px]"><span className="text-white/65">{name}</span><b className="text-white/35">{Math.round(value)}</b></div><div className="h-1.5 overflow-hidden rounded-full bg-white/[.08]"><div className="h-full rounded-full bg-[#a78bfa]" style={{width:`${Math.max(3,Math.min(100,(Number(value||0)/12)*100))}%`}}/></div></div>)}{!topInterests.length&&<p className="text-[9px] text-white/35">Aucune préférence définie pour l'instant.</p>}</div><button onClick={()=>setShowAlgoTuning((value)=>!value)} className="mt-4 w-full rounded-xl border border-white/10 bg-white/[.05] px-3 py-2.5 text-[9px] font-bold text-white/65 hover:bg-white/[.09]">{showAlgoTuning?"Masquer les réglages":"Personnaliser l'algorithme"}</button></section><section className="rounded-2xl border border-white/[.08] bg-white/[.035] p-4"><div className="flex items-center justify-between"><b className="text-[9px] font-black uppercase tracking-[.16em] text-white/75">Bibliothèque</b><Icon name="bookmark" size={15} className="text-white/40"/></div><p className="mt-2 text-2xl font-black">{algoCollections.length}</p><p className="text-[8px] text-white/35">collection(s) sur cet appareil</p><button onClick={()=>{setShowAlgoInfo(false);goTo("Collections");}} className="mt-3 w-full rounded-xl bg-white/[.07] px-3 py-2.5 text-[9px] font-bold text-white/65 hover:bg-white/[.11]">Ouvrir la bibliothèque</button></section><section className="rounded-2xl border border-white/[.08] bg-white/[.035] p-4"><b className="text-[9px] font-black uppercase tracking-[.16em] text-white/75">Raccourcis</b><div className="mt-3 space-y-1">{[{label:"Trouver des contenus",text:"Trouve des vidéos sur "},{label:"Rencontrer des créateurs",text:"Cherche des comptes et communautés autour de "},{label:"Organiser mes idées",text:"Crée une collection "}].map((item)=><button key={item.label} onClick={()=>setAlgoInput(item.text)} className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-[9px] text-white/55 hover:bg-white/[.05] hover:text-white">{item.label}<Icon name="arrow" size={12}/></button>)}</div></section></aside>
            </div>

            {algoPanelTab === "brain" && <section className="sociality-algo-v44-content min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              <header className="mb-4 rounded-2xl border border-violet-300/15 bg-gradient-to-br from-[#211b31] to-[#171c26] p-4 sm:p-5"><p className="text-[8px] font-black uppercase tracking-[.2em] text-violet-300">ALGO · ARCHITECTURE HYBRIDE</p><h3 className="mt-2 text-xl font-black text-white">Le moteur derrière ALGO</h3><p className="mt-2 max-w-2xl text-[10px] leading-5 text-slate-400">ALGO conserve ses connaissances, sa mémoire SOCIALITY et ses fonctions de plateforme. Selon la configuration serveur, la génération conversationnelle peut utiliser Qwen, le moteur neuronal privé ou le moteur Core local.</p><div className="mt-3 inline-flex rounded-full border border-emerald-300/15 bg-emerald-300/[.06] px-3 py-1.5 text-[8px] font-bold text-emerald-100/75">Version {ALGO_CORE_VERSION} · {algoCloudStatus === "synced" ? "mémoire synchronisée" : "mode local disponible"}</div></header>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{[
                ["Language Engine","Normalise les variantes, accents et formulations françaises."],
                ["Intent Engine","Classe les demandes : aide, vidéo, profil, messagerie, calcul, découverte…"],
                ["Context Engine","Réutilise les sujets des derniers messages de la discussion active."],
                ["Knowledge Base","Retrouve des connaissances officielles et celles validées par l'administration."],
                ["Response Engine","Compose une réponse selon les sources, le contexte et le style choisi."],
                ["Action Engine","Transmet les actions explicites au routeur local SOCIALITY, sans inventer leur exécution."],
                ["Personality Engine","Adapte le ton et la longueur sans changer les faits ni les permissions."],
                ["Feedback Engine","Collecte les retours utiles pour que l'équipe examine et améliore les connaissances."],
                ["Recommendation Engine","Conserve le classement SOCIALITY existant : intérêts, fraîcheur, abonnements et diversité."],
              ].map(([title,description],index)=><article key={title} className="rounded-2xl border border-white/[.08] bg-[#171a27] p-4"><span className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-300/15 bg-violet-300/[.07] text-[10px] font-black text-violet-200">0{index+1}</span><h4 className="mt-3 text-[11px] font-extrabold text-white">{title}</h4><p className="mt-1 text-[9px] leading-5 text-slate-400">{description}</p></article>)}</div>
              <div className="mt-3 rounded-2xl border border-amber-300/15 bg-amber-300/[.045] p-4"><h4 className="text-[10px] font-extrabold text-amber-100">Limite actuelle, expliquée clairement</h4><p className="mt-1 text-[9px] leading-5 text-amber-100/60">ALGO CORE n'est pas un grand modèle de langage généraliste. Il est spécialisé dans SOCIALITY et ses connaissances chargées. Lorsqu'il manque une information fiable, il pose une question ou indique sa limite plutôt que d'inventer.</p></div>
            </section>}

            {algoPanelTab === "personality" && <section className="sociality-algo-v44-content min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              <header className="mb-4 rounded-2xl border border-white/[.08] bg-[#171a27] p-4"><p className="text-[8px] font-black uppercase tracking-[.2em] text-violet-300">ALGO · PERSONALITY ENGINE</p><h3 className="mt-2 text-xl font-black text-white">Sa façon de te répondre</h3><p className="mt-1 text-[10px] leading-5 text-slate-400">Ces réglages modifient le ton et le niveau de détail. Ils n'autorisent pas ALGO à inventer des faits.</p></header>
              <section className="mb-4 rounded-2xl border border-white/[.1] bg-[#171a27] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="text-[8px] font-black uppercase tracking-[.16em] text-violet-200/80">FOURNISSEUR IA EXTERNE</p><h4 className="mt-1 text-[11px] font-extrabold text-white">{algoProviderStatus?.modelVersion || "Qwen 3.8 Flash"} · Alibaba Cloud</h4><p className="mt-1 max-w-2xl text-[9px] leading-5 text-slate-400">{algoProviderStatus?.configured ? `Lorsque tu l'autorises, ton message et jusqu'à 8 messages récents sont envoyés à Alibaba Cloud pour générer une réponse. Tu peux retirer ton accord à tout moment. ${algoProviderStatus?.memoriesSharedWithProvider ? "Le réglage serveur autorise aussi l'envoi des souvenirs approuvés." : "Les souvenirs personnels restent exclus par défaut."}` : "Le fournisseur Qwen doit d'abord être configuré par l'équipe sur le serveur. ALGO continue d'utiliser son moteur local."}</p></div><span className={`rounded-full px-2.5 py-1.5 text-[8px] font-black ${algoProviderStatus?.configured ? "bg-emerald-300/10 text-emerald-100" : "bg-white/[.06] text-white/45"}`}>{algoProviderStatus?.configured ? (algoProviderStatus.connectionVerified ? "CONNEXION TESTÉE" : "CONFIGURÉ · NON TESTÉ") : "NON CONFIGURÉ"}</span></div><label className={`mt-4 flex items-center justify-between gap-4 rounded-xl border border-white/[.08] bg-black/15 p-3 ${algoProviderStatus?.configured ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}><span><b className="block text-[10px] text-white">Autoriser Qwen pour mes conversations</b><small className="mt-1 block text-[8px] leading-4 text-slate-400">Désactivé par défaut · {algoQwenSaving ? "enregistrement…" : "accord enregistré dans ton compte SOCIALITY."}</small></span><input type="checkbox" checked={algoQwenConsent} disabled={!algoProviderStatus?.configured || !algoPrefsReady || algoQwenSaving || serverAuthStatus !== "authenticated"} onChange={async (event)=>{const next=event.target.checked;const preferences={interestScores,mutedCategories,personalizationEnabled:algoPersonalization,chronological:algoChronological,personality:algoPersonality,responseLength:algoResponseLength,qwenProviderEnabled:next};const previousPreferences={...preferences,qwenProviderEnabled:!next};if(algoPrefsSyncRef.current.timer)window.clearTimeout(algoPrefsSyncRef.current.timer);algoPrefsSyncRef.current.lastSynced=JSON.stringify(preferences);setAlgoQwenConsent(next);setAlgoQwenSaving(true);setAlgoCloudStatus("loading");try{const result=await socialityRequest("/api/algo/preferences",{method:"PATCH",body:{preferences}});algoPrefsSyncRef.current.lastSynced=JSON.stringify(result.preferences||preferences);setAlgoCloudStatus("synced");notify(next?"Qwen est autorisé pour tes conversations. Tu peux retirer cet accord ici.":"Qwen est désactivé. ALGO repasse sur son moteur local.");}catch(error){setAlgoQwenConsent(!next);algoPrefsSyncRef.current.lastSynced=JSON.stringify(previousPreferences);setAlgoCloudStatus("local");notify(error?.message||"Impossible d'enregistrer ce réglage.");}finally{setAlgoQwenSaving(false);}}} className="h-5 w-5 shrink-0 accent-violet-400"/></label><p className="mt-2 text-[8px] text-slate-500">{algoProviderStatus?.connectionVerified ? "Connexion vérifiée par une réponse réelle de Qwen. " : "État de connexion non vérifié : le premier message autorisé effectuera le vrai test API. "}Aucun appel de test ni coût n'est déclenché par cet écran.</p></section>
              <div className="grid gap-2 sm:grid-cols-2">{[{id:"friendly",label:"Amical",description:"Naturel, chaleureux et direct."},{id:"professional",label:"Professionnel",description:"Structuré, clair et mesuré."},{id:"playful",label:"Dynamique",description:"Plus expressif, sans perdre la précision."},{id:"calm",label:"Calme",description:"Posé, rassurant et sans précipitation."}].map((option)=><button key={option.id} type="button" onClick={()=>setAlgoPersonality(option.id)} aria-pressed={algoPersonality===option.id} className={`rounded-2xl border p-4 text-left transition ${algoPersonality===option.id?"border-violet-300/40 bg-violet-300/[.09]":"border-white/[.08] bg-[#171a27] hover:border-white/20"}`}><span className="flex items-center justify-between gap-2"><b className="text-[11px] text-white">{option.label}</b><span className={`h-2.5 w-2.5 rounded-full ${algoPersonality===option.id?"bg-violet-300 shadow-[0_0_12px_rgba(196,181,253,.8)]":"bg-white/15"}`}/></span><span className="mt-1 block text-[9px] leading-5 text-slate-400">{option.description}</span></button>)}</div>
              <div className="mt-4 rounded-2xl border border-white/[.08] bg-[#171a27] p-4"><h4 className="text-[10px] font-extrabold text-white">Longueur des réponses</h4><div className="mt-3 grid grid-cols-3 gap-2">{[{id:"concise",label:"Courte"},{id:"balanced",label:"Équilibrée"},{id:"detailed",label:"Détaillée"}].map((option)=><button key={option.id} type="button" onClick={()=>setAlgoResponseLength(option.id)} aria-pressed={algoResponseLength===option.id} className={`rounded-xl px-3 py-2.5 text-[9px] font-bold ${algoResponseLength===option.id?"bg-violet-400/20 text-violet-100":"bg-white/[.05] text-white/50 hover:bg-white/[.09]"}`}>{option.label}</button>)}</div><p className="mt-3 text-[8px] text-slate-500">{algoCloudStatus === "synced" ? "Préférences enregistrées dans Neon." : "Préférences conservées localement jusqu'à la synchronisation."}</p></div>
              <div className="mt-4 rounded-2xl border border-rose-300/15 bg-rose-300/[.035] p-4"><h4 className="text-[10px] font-extrabold text-rose-100">Historique et confidentialité</h4><p className="mt-1 text-[9px] leading-5 text-rose-100/55">L'historique synchronisé est associé à ton compte SOCIALITY. Effacer l'historique ALGO ne supprime pas tes publications, messages privés, photos ou autres données du réseau.</p><button type="button" onClick={()=>void clearAlgoHistory()} className="mt-3 rounded-full border border-rose-300/20 bg-rose-300/[.08] px-4 py-2.5 text-[9px] font-extrabold text-rose-100 hover:bg-rose-300/[.14]">Effacer mon historique ALGO</button></div>
            </section>}

            {algoPanelTab === "lab" && String(profile.role || "").toLowerCase().replace(/[\s-]+/g,"_") === "super_admin" && <SocialityAlgoLab/>}
          </div>
        </section>
      </>}

      {page !== "Réels" && <button ref={algoButtonRef} onPointerDown={(event)=>{if(event.button!==0)return;const rect=event.currentTarget.getBoundingClientRect();algoDragRef.current={active:true,pointerId:event.pointerId,offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top,startX:event.clientX,startY:event.clientY,moved:false};event.currentTarget.setPointerCapture?.(event.pointerId);}} onClick={(event)=>{if(algoDragRef.current.moved){algoDragRef.current.moved=false;return;}setShowAlgoInfo(value=>{const next=!value;setAlgoFaceExpression(next?"happy":"idle");return next;});}} aria-label="Discuter avec ALGO" aria-expanded={showAlgoInfo} title="ALGO · déplacer pour repositionner" style={algoButtonPosition?{left:algoButtonPosition.left,top:algoButtonPosition.top,right:"auto",bottom:"auto",transform:"none",touchAction:"none"}:{touchAction:"none"}} className={`sociality-algo-float fixed z-[59] flex h-[56px] w-[56px] items-center justify-center rounded-full border border-white/75 bg-[linear-gradient(145deg,#49494d,#1b1b1d_65%,#74747a)] text-white shadow-[0_12px_34px_rgba(0,0,0,.38),0_0_0_5px_rgba(255,255,255,.045)] transition duration-200 hover:shadow-[0_16px_38px_rgba(0,0,0,.48)] active:scale-95 ${algoButtonPosition?"":"right-3 bottom-28 sm:bottom-auto sm:right-5 sm:top-1/2 sm:-translate-y-1/2"}`}>
        <span className="absolute inset-[4px] rounded-full border border-white/15"/><AlgoFace expression={algoFaceMood} color={ledColor} enabled={ledEnabled && algoFaceEnabled} motion={algoFaceMotion} tone={resolvedTheme} className="relative h-9 w-9"/><span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#242426] bg-[#d8d8dc]"/><span className="algo-float-label absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border border-white/20 bg-[#1a1a1c] px-1.5 py-0.5 text-[7px] font-black tracking-wide text-white">ALGO</span>
      </button>}

      {modal === "wallpaper-welcome" && <div className="sociality-wallpaper-welcome-overlay fixed inset-0 z-[95] flex items-center justify-center bg-[#111827]/45 p-4 backdrop-blur-md"><section role="dialog" aria-modal="true" aria-labelledby="wallpaper-welcome-title" className="sociality-wallpaper-welcome w-full max-w-[430px] overflow-hidden rounded-[28px] border border-white/70 bg-white shadow-[0_28px_100px_rgba(20,25,40,.28)]"><div className="relative overflow-hidden bg-gradient-to-br from-[#171923] via-[#343047] to-[#8d79d2] p-5 text-white"><div className="absolute -right-8 -top-12 h-40 w-40 rounded-full bg-white/10 blur-2xl"/><div className="relative flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/10"><Icon name="spark" size={22}/></span><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/60">ALGO · SOCIAL CORE</p><h2 id="wallpaper-welcome-title" className="mt-1 text-lg font-black">Petite question d'ambiance</h2></div></div></div><div className="p-5"><div className="overflow-hidden rounded-2xl border border-[#e4e5eb] bg-[#f5f6f8]"><img src="/backgrounds/sociality-fond-2.jpg" alt="Fond 2 SOCIALITY" className="h-36 w-full object-cover object-center"/></div><h3 className="mt-4 text-base font-black text-[#292d38]">Fond 2 · nouvelle identité SOCIALITY</h3><p className="mt-1 text-xs leading-5 text-[#737988]">Fond 2 est le fond principal de SOCIALITY. Les huit autres visuels restent disponibles dans ta bibliothèque.</p><div className="mt-4 grid grid-cols-2 gap-2"><button onClick={()=>chooseWallpaper("fond-2")} className="rounded-full bg-[#282435] px-4 py-3 text-[11px] font-extrabold text-white">Utiliser Fond 2</button><button onClick={()=>setModal("wallpaper-picker")} className="rounded-full border border-[#dfe1e8] bg-white px-4 py-3 text-[11px] font-extrabold text-[#494e5c]">Non, je change</button></div></div></section></div>}

      {modal === "wallpaper-picker" && <div className="sociality-wallpaper-picker-overlay fixed inset-0 z-[95] flex items-center justify-center bg-[#111827]/60 p-3 backdrop-blur-md" onClick={()=>setModal("")}><section role="dialog" aria-modal="true" aria-labelledby="wallpaper-picker-title" onClick={(event)=>event.stopPropagation()} className="sociality-wallpaper-picker max-h-[92dvh] w-full max-w-[760px] overflow-y-auto rounded-[26px] border border-white/70 bg-white p-4 text-[#292d38] shadow-[0_28px_100px_rgba(20,25,40,.35)] sm:p-5"><div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-[#8269bd]">PERSONNALISATION · WALLPAPER STUDIO</p><h2 id="wallpaper-picker-title" className="mt-1 text-xl font-black">Crée ton ambiance</h2><p className="mt-1 text-xs text-[#737988]">Photo, vidéo courte ou design SVG. Les blocs s'adaptent automatiquement au contraste.</p></div><button onClick={()=>setModal("")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f1f1f5] text-[#656b78]" aria-label="Fermer"><Icon name="close" size={17}/></button></div>
        <div className="mb-4 overflow-hidden rounded-2xl border border-[#e4e5eb] bg-[#eef0f4]">
          <div className="relative h-36 sm:h-44" style={{background: wallpaperStyle === "design" ? `linear-gradient(135deg,${wallpaperColorA},${wallpaperColorB})` : wallpaperStyle === "night" ? "linear-gradient(145deg,#101828,#26304a)" : "linear-gradient(145deg,#f7f8fb,#dce2ed)"}}>
            {wallpaperMediaUrl && wallpaperMediaType === "image" && <img src={wallpaperMediaUrl} alt="Aperçu du fond importé" className="absolute inset-0 h-full w-full object-cover"/>}
            {wallpaperMediaUrl && wallpaperMediaType === "video" && <video src={wallpaperMediaUrl} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover"/>}
            {!wallpaperMediaUrl && wallpaperStyle === "night" && <img src="/auth/sociality-cyber-night.jpg" alt="Fond City Night SOCIALITY" className="absolute inset-0 h-full w-full object-cover"/>}
            {!wallpaperMediaUrl && wallpaperStyle === "city" && <img src="/sociality-city-wallpaper.png" alt="Ville SOCIALITY" className="absolute inset-0 h-full w-full object-cover"/>}
            {!wallpaperMediaUrl && wallpaperStyle === "blue-depth" && <img src="/auth/sociality-blue-depth.jpg" alt="Fond Blue Depth SOCIALITY" className="absolute inset-0 h-full w-full object-cover"/>}
            {!wallpaperMediaUrl && wallpaperStyle === "golden-hour" && <img src="/auth/sociality-golden-hour.jpg" alt="Fond Golden Hour SOCIALITY" className="absolute inset-0 h-full w-full object-cover"/>}
            {!wallpaperMediaUrl && /^fond-[1-9]$/.test(wallpaperStyle) && <img src={`/backgrounds/sociality-${wallpaperStyle}.jpg`} alt={`Fond ${wallpaperStyle.slice(5)} SOCIALITY`} className="absolute inset-0 h-full w-full object-cover"/>}
            {!wallpaperMediaUrl && wallpaperStyle === "design" && <svg viewBox="0 0 600 220" preserveAspectRatio="none" className="absolute inset-0 h-full w-full opacity-50"><defs><pattern id="wallpaperPreviewPattern" width="54" height="54" patternUnits="userSpaceOnUse">{wallpaperPattern === "dots" ? <circle cx="5" cy="5" r="2" fill="currentColor"/> : wallpaperPattern === "grid" ? <path d="M54 0H0V54" fill="none" stroke="currentColor" strokeWidth=".8"/> : wallpaperPattern === "waves" ? <path d="M0 14 Q13 2 27 14 T54 14 M0 40 Q13 28 27 40 T54 40" fill="none" stroke="currentColor" strokeWidth="1.2"/> : <><circle cx="27" cy="27" r="18" fill="none" stroke="currentColor"/><circle cx="27" cy="27" r="7" fill="none" stroke="currentColor"/><path d="M27 0V54M0 27H54" stroke="currentColor" opacity=".4"/></>}</pattern></defs><rect width="600" height="220" fill="url(#wallpaperPreviewPattern)"/></svg>}
            <div className="absolute bottom-3 left-3 rounded-full border border-white/40 bg-black/30 px-3 py-1.5 text-[9px] font-bold text-white backdrop-blur-md">APERÇU · {wallpaperTone === "auto" ? `AUTO ${wallpaperDetectedTone === "dark" ? "SOMBRE" : "CLAIR"}` : wallpaperTone.toUpperCase()}</div>
          </div>
        </div>
        <div className="mb-5"><h3 className="mb-2 text-xs font-black uppercase tracking-[.12em] text-[#555b69]">Bibliothèque officielle · 9 fonds monochromes</h3><p className="mb-3 text-[10px] text-[#737988]">Fond 2 est le fond principal. Les huit autres visuels enrichissent la bibliothèque et restent sélectionnables.</p><div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{Array.from({ length: 9 }, (_, index) => index + 1).map((number) => <button key={number} type="button" onClick={() => chooseWallpaper(`fond-${number}`)} aria-pressed={wallpaperStyle === `fond-${number}`} className={`overflow-hidden rounded-xl border-2 text-left ${wallpaperStyle === `fond-${number}` ? "border-[#9275e9]" : "border-[#e5e6ec]"}`}><img src={`/backgrounds/sociality-fond-${number}.jpg`} alt={`Fond ${number}`} loading="lazy" className="h-28 w-full object-cover"/><span className="block p-2 text-[10px] font-extrabold">Fond {number}{number === 2 ? " · PRINCIPAL" : ""}</span></button>)}</div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          
          <button onClick={()=>chooseWallpaper("city")} aria-pressed={wallpaperStyle==="city"} className={`overflow-hidden rounded-xl border-2 text-left ${wallpaperStyle==="city"?"border-[#9275e9]":"border-[#e5e6ec]"}`}><img src="/sociality-city-wallpaper.png" alt="City" className="h-20 w-full object-cover"/><span className="block p-2 text-[10px] font-extrabold">City</span></button>
          <button onClick={()=>chooseWallpaper("blue-depth")} aria-pressed={wallpaperStyle==="blue-depth"} className={`overflow-hidden rounded-xl border-2 text-left ${wallpaperStyle==="blue-depth"?"border-[#9275e9]":"border-[#e5e6ec]"}`}><img src="/auth/sociality-blue-depth.jpg" alt="Blue Depth" className="h-20 w-full object-cover"/><span className="block p-2 text-[10px] font-extrabold">Blue Depth</span></button>
          <button onClick={()=>chooseWallpaper("golden-hour")} aria-pressed={wallpaperStyle==="golden-hour"} className={`overflow-hidden rounded-xl border-2 text-left ${wallpaperStyle==="golden-hour"?"border-[#9275e9]":"border-[#e5e6ec]"}`}><img src="/auth/sociality-golden-hour.jpg" alt="Golden Hour" className="h-20 w-full object-cover"/><span className="block p-2 text-[10px] font-extrabold">Golden Hour</span></button>
          <button onClick={()=>chooseWallpaper("minimal")} aria-pressed={wallpaperStyle==="minimal"} className={`overflow-hidden rounded-xl border-2 text-left ${wallpaperStyle==="minimal"?"border-[#9275e9]":"border-[#e5e6ec]"}`}><span className="block h-20 bg-[radial-gradient(ellipse_at_15%_10%,rgba(180,190,207,.25),transparent_42%),repeating-linear-gradient(135deg,rgba(60,68,82,.08)_0_1px,transparent_1px_18px),linear-gradient(180deg,#fff,#eef0f4)]"/><span className="block p-2 text-[10px] font-extrabold">Minimal</span></button>
          <button onClick={()=>{setWallpaperStyle("design");setWallpaperScope("global");setWallpaperMediaKey("");setWallpaperServerMediaId("");setWallpaperMediaType("");setWallpaperMediaUrl("");setWallpaperTone("auto");setWallpaperPromptSeen(true);}} aria-pressed={wallpaperStyle==="design"} className={`overflow-hidden rounded-xl border-2 text-left ${wallpaperStyle==="design"?"border-[#9275e9]":"border-[#e5e6ec]"}`}><span className="block h-20 bg-[radial-gradient(circle at 25% 20%,#b8a8e6,transparent 42%),repeating-linear-gradient(135deg,#d7d9e1 0 1px,#f5f6f8 1px 12px)]"/><span className="block p-2 text-[10px] font-extrabold">Motif personnalisé</span></button>
        </div></div>
        <div className="mb-5 rounded-2xl border border-[#e6e7ed] bg-[#fafbfc] p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-black uppercase tracking-[.12em] text-[#555b69]">Utiliser une photo de ton appareil</h3><p className="mt-1 text-[10px] text-[#858b99]">JPG, PNG ou WebP jusqu'à 3 Mo : stockage privé SOCIALITY et synchronisation du compte. MP4/WebM jusqu'à 25 Mo : aperçu local uniquement.</p></div><label className="cursor-pointer rounded-full bg-[#292435] px-4 py-2.5 text-[10px] font-extrabold text-white">Importer une photo / vidéo<input type="file" accept="image/jpeg,image/png,image/webp,image/*,video/mp4,video/webm" onChange={handleWallpaperUpload} className="sr-only"/></label></div><p className="text-[10px] text-[#858b99]">{wallpaperMediaType ? (wallpaperServerMediaId ? "Photo enregistrée dans le stockage privé de ton compte." : "Vidéo enregistrée uniquement dans ce navigateur.") : "Aucun média personnel sélectionné."}</p></div>
        {wallpaperMediaUrl && <div className="mb-5 rounded-2xl border border-[#e6e7ed] bg-[#fafbfc] p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-xs font-black uppercase tracking-[.12em] text-[#555b69]">Application du fond</h3><p className="mt-1 text-[10px] text-[#858b99]">Le résultat est visible derrière les écrans SOCIALITY.</p></div><select value={wallpaperScope} onChange={event=>setWallpaperScope(event.target.value)} className="rounded-xl border border-[#dfe1e8] bg-white px-3 py-2 text-[10px] font-bold text-[#303441]"><option value="global">Toute l'application</option><option value="section">Une section</option></select></div>
          {wallpaperScope === "section" && <label className="mb-3 block text-[10px] font-bold text-[#626978]">Section concernée<select value={wallpaperTargetPage} onChange={event=>setWallpaperTargetPage(event.target.value)} className="mt-1 w-full rounded-xl border border-[#dfe1e8] bg-white px-3 py-2.5 text-xs">{APPEARANCE_PAGE_OPTIONS.map(name=><option key={name} value={name}>{name}</option>)}</select></label>}
          <div className="mt-3 rounded-2xl border border-[#e3e5eb] bg-white p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-black uppercase tracking-[.12em] text-[#555b69]">Aperçu réel du fond</p><p className="mt-1 text-[9px] text-[#858b99]">Les réglages ci-dessous modifient aussi cet aperçu en direct.</p></div><div className="flex gap-1 rounded-full bg-[#eef0f4] p-1"><button type="button" onClick={()=>setWallpaperPreviewMode("mobile")} className={`rounded-full px-3 py-1.5 text-[9px] font-bold ${wallpaperPreviewMode==="mobile"?"bg-[#292435] text-white":"text-[#626978]"}`}>Mobile</button><button type="button" onClick={()=>setWallpaperPreviewMode("desktop")} className={`rounded-full px-3 py-1.5 text-[9px] font-bold ${wallpaperPreviewMode==="desktop"?"bg-[#292435] text-white":"text-[#626978]"}`}>Ordinateur</button></div></div>
            <div className={`relative mx-auto overflow-hidden rounded-[22px] border border-[#cfd3dc] shadow-inner ${wallpaperPreviewMode==="mobile"?"w-[138px]":"w-full max-w-[430px]"}`} style={{aspectRatio:wallpaperPreviewMode==="mobile"?"9 / 16":"16 / 9",background:appearancePaletteEnabled?appearancePalette.page:"#161a22"}}>
              {wallpaperMediaType==="image" && wallpaperMediaUrl && <img src={wallpaperMediaUrl} alt="Aperçu du fond importé" className="absolute inset-0 h-full w-full object-cover" style={{objectPosition:`${wallpaperAdjustments.x}% ${wallpaperAdjustments.y}%`,transform:`scale(${wallpaperAdjustments.scale/100}) rotate(${wallpaperAdjustments.rotation||0}deg)`,transformOrigin:`${wallpaperAdjustments.x}% ${wallpaperAdjustments.y}%`,filter:`brightness(${wallpaperAdjustments.brightness}%) contrast(${wallpaperAdjustments.contrast}%) saturate(${wallpaperAdjustments.saturation}%) blur(${wallpaperAdjustments.blur}px)`,opacity:wallpaperAdjustments.opacity/100}}/>}
              {wallpaperMediaType==="video" && wallpaperMediaUrl && <video src={wallpaperMediaUrl} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" style={{objectPosition:`${wallpaperAdjustments.x}% ${wallpaperAdjustments.y}%`,transform:`scale(${wallpaperAdjustments.scale/100}) rotate(${wallpaperAdjustments.rotation||0}deg)`,filter:`brightness(${wallpaperAdjustments.brightness}%) contrast(${wallpaperAdjustments.contrast}%) saturate(${wallpaperAdjustments.saturation}%) blur(${wallpaperAdjustments.blur}px)`,opacity:wallpaperAdjustments.opacity/100}}/>}
              {wallpaperMediaUrl && <div className="absolute inset-0" style={{background:`rgba(0,0,0,${wallpaperAdjustments.overlay/100})`}}/>}
              <div className="absolute inset-0 flex flex-col justify-between p-3" style={{color:appearancePaletteEnabled?appearancePalette.text:"#fff"}}><div className="flex items-center justify-between text-[8px] font-black tracking-[.12em]"><span>SOCIALITY</span><span>•••</span></div><div className="rounded-xl border p-2.5 backdrop-blur-md" style={{background:appearancePaletteEnabled?`${appearancePalette.surface}dd`:"rgba(17,22,32,.78)",borderColor:appearancePaletteEnabled?appearancePalette.border:"rgba(255,255,255,.25)"}}><p className="text-[9px] font-black">Ton univers</p><p className="mt-1 text-[7px] opacity-80">Un aperçu de tes cartes et contenus.</p><div className="mt-2 h-1.5 w-2/3 rounded-full" style={{background:appearancePaletteEnabled?appearancePalette.active:"#b8b9c4"}}/></div><div className="flex items-center justify-around rounded-full border px-2 py-2 text-[8px] backdrop-blur-lg" style={{background:appearancePaletteEnabled?`${appearancePalette.surface}dd`:"rgba(18,22,30,.78)",borderColor:appearancePaletteEnabled?appearancePalette.border:"rgba(255,255,255,.25)"}}><span>⌂</span><span>⌕</span><span>＋</span><span>♡</span><span>◯</span></div></div>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[["x","Position horizontale",0,100,1],["y","Position verticale",0,100,1],["scale","Zoom",100,180,1],["rotation","Rotation",-180,180,1],["brightness","Luminosité",40,140,1],["contrast","Contraste",50,160,1],["saturation","Saturation",0,180,1],["opacity","Opacité",20,100,1],["blur","Flou",0,12,1],["overlay","Voile de lisibilité",0,75,1]].map(([key,label,min,max,step])=><label key={key} className="block text-[10px] font-bold text-[#626978]">{label} · {wallpaperAdjustments[key]}{key==="blur"?" px":key==="rotation"?"°":key==="overlay"||key==="opacity"||key==="brightness"||key==="contrast"||key==="saturation"?"%":""}<input type="range" min={min} max={max} step={step} value={wallpaperAdjustments[key]} onChange={event=>setWallpaperAdjustments(current=>({...current,[key]:Number(event.target.value)}))} className="mt-2 w-full accent-[#292435]"/></label>)}
          </div>
          <div className="mt-3 flex flex-wrap justify-between gap-2"><div className="flex flex-wrap gap-2"><button onClick={()=>setWallpaperAdjustments(DEFAULT_WALLPAPER_ADJUSTMENTS)} className="rounded-full border border-[#dfe1e8] bg-white px-3 py-2 text-[10px] font-bold text-[#4f5664]">Réinitialiser l'image</button>{wallpaperServerMediaId && <button onClick={deleteServerWallpaper} className="rounded-full border border-red-200 bg-white px-3 py-2 text-[10px] font-bold text-red-600">Supprimer du compte</button>}</div><span className="self-center text-[9px] text-[#858b99]">Aperçu ajusté en direct · sauvegarde avec tes préférences</span></div>
        </div>}
        <div className="rounded-2xl border border-[#e6e7ed] bg-[#fafbfc] p-3"><div className="mb-3"><h3 className="text-xs font-black uppercase tracking-[.12em] text-[#555b69]">Compose un design avec motifs SVG</h3><p className="mt-1 text-[10px] text-[#858b99]">Choisis deux couleurs et un motif pour créer ton fond.</p></div><div className="grid grid-cols-2 gap-3"><label className="text-[10px] font-bold text-[#626978]">Couleur principale<input aria-label="Couleur principale du fond" type="color" value={wallpaperColorA} onChange={(event)=>setWallpaperColorA(event.target.value)} className="mt-1 h-10 w-full cursor-pointer rounded-lg border border-[#dfe1e8] bg-white p-1"/></label><label className="text-[10px] font-bold text-[#626978]">Couleur secondaire<input aria-label="Couleur secondaire du fond" type="color" value={wallpaperColorB} onChange={(event)=>setWallpaperColorB(event.target.value)} className="mt-1 h-10 w-full cursor-pointer rounded-lg border border-[#dfe1e8] bg-white p-1"/></label></div><div className="mt-3 grid grid-cols-4 gap-2">{[{id:"orbits",label:"Orbes"},{id:"dots",label:"Points"},{id:"grid",label:"Grille"},{id:"waves",label:"Vagues"}].map((item)=><button key={item.id} onClick={()=>setWallpaperPattern(item.id)} className={`rounded-xl border p-2 text-center ${wallpaperPattern===item.id?"border-[#9275e9] bg-[#f0ebff] text-[#5b438e]":"border-[#e5e6ec] bg-white text-[#687080]"}`}><span className="mx-auto mb-1 flex h-8 w-full items-center justify-center rounded-lg bg-[#edf0f5] text-lg">{item.id==="orbits"?"◎":item.id==="dots"?"⠿":item.id==="grid"?"▦":"≋"}</span><span className="text-[9px] font-bold">{item.label}</span></button>)}</div><button onClick={applyDesignWallpaper} className="mt-3 w-full rounded-full bg-[#6f55bc] py-3 text-[11px] font-extrabold text-white shadow-[0_8px_20px_rgba(111,85,188,.2)]">Appliquer mon design SVG</button></div>
        <div className="sociality-wallpaper-contrast mt-4 rounded-2xl border border-[#e6e7ed] p-3"><div className="mb-2"><h3 className="text-xs font-black uppercase tracking-[.12em] text-[#555b69]">Contraste du fond</h3><p className="mt-1 text-[10px] text-[#858b99]">Règle le voile appliqué à ton arrière-plan. L’interface SOCIALITY reste en mode sombre sur tous les appareils.</p></div><div className="flex flex-wrap gap-2">{[{id:"auto",label:"Contraste auto"},{id:"dark",label:"Voile sombre"}].map((item)=><button key={item.id} onClick={()=>setWallpaperTone(item.id)} aria-pressed={wallpaperTone===item.id} className={`rounded-full border px-3 py-2 text-[10px] font-extrabold ${wallpaperTone===item.id?"border-[#8065cc] bg-[#262238] text-[#ded4ff]":"border-[#343b48] bg-[#1a202a] text-[#aeb8c7]"}`}>{item.label}</button>)}</div></div>
      </section></div>}

      {modal === "appearance" && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-md" onClick={() => setModal("")}><div onClick={(event) => event.stopPropagation()} className="relative max-h-[92dvh] w-full max-w-[520px] overflow-y-auto overscroll-contain rounded-[28px] border border-white/10 bg-[#171c26] p-5 shadow-[0_28px_100px_rgba(0,0,0,.7)]"><div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-[#a78bfa]/15 blur-3xl"/><div className="relative mb-5 flex items-center justify-between"><div><p className="text-[9px] font-black uppercase tracking-[.23em] text-[#a78bfa]">THE NEW UNIVERSE</p><h2 className="mt-1 text-xl font-black text-[#f2f4f8]">Personnaliser SOCIALITY</h2><p className="mt-1 text-xs text-[#98a5b8]">Configure l'ambiance lumineuse de ton espace.</p><p className="mt-1 text-[10px] font-semibold" role="status">{appearanceSyncStatus === "synced" ? "Réglages synchronisés (hors images importées)" : appearanceSyncStatus === "syncing" ? "Synchronisation en cours…" : appearanceSyncStatus === "offline" ? "Hors ligne · copie locale conservée" : appearanceSyncStatus === "conflict" ? "Conflit de version · dernière version serveur chargée" : appearanceSyncStatus === "unavailable" ? "Synchronisation serveur indisponible · migration V27 requise" : "Préférences locales"}</p><p className="mt-1 text-[9px] leading-4 text-[#8290a4]">Les réglages et les fonds image enregistrés dans ton compte se synchronisent. Les vidéos de fond restent locales à cet appareil.</p></div><button onClick={() => setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#b5bfd0] hover:bg-white/10" aria-label="Fermer"><Icon name="close" size={18}/></button></div>
        <div className="relative mb-3 rounded-[22px] border border-white/8 bg-[#10151e] p-4"><div className="mb-3 flex items-center justify-between gap-3"><p className="text-sm font-extrabold text-[#e8ecf4]">Thème de SOCIALITY</p><span className="sociality-dark-mode-pill"><Icon name="moon" size={14}/> Sombre</span></div><p className="text-[10px] leading-5 text-[#8f9bae]">Le thème clair est temporairement désactivé pendant l’harmonisation des composants. Ton interface reste en mode sombre sur tous tes appareils.</p></div>
        <div className="relative mb-3 rounded-[22px] border border-white/8 bg-[#10151e] p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-extrabold text-[#e8ecf4]">Fond d'écran</p><p className="mt-1 text-[10px] text-[#8f9bae]">{({city:"City · ville en construction",minimal:"Minimal · blanc architectural",night:"Fond 2 · fumée monochrome","blue-depth":"Blue Depth · ambiance bleue","golden-hour":"Golden Hour · ambiance urbaine",design:"Motif personnalisé",custom:"Photo / vidéo personnelle"})[wallpaperStyle] || "Fond personnalisé"}</p></div><button onClick={()=>setModal("wallpaper-picker")} className="rounded-full bg-[#2b2442] px-3 py-2 text-[10px] font-bold text-[#c9b7ff]">Changer</button></div><p className="mt-2 text-[9px] text-[#8f9bae]">Fond 2 est le fond principal des comptes sans personnalisation enregistrée. Les huit autres fonds de la bibliothèque restent disponibles.</p></div>
        <div className="relative mb-3 rounded-[22px] border border-white/8 bg-[#10151e] p-4"><div className="mb-3"><p className="text-sm font-extrabold text-[#e8ecf4]">Couleur signature</p><p className="mt-1 text-[10px] text-[#8f9bae]">Palette OG, sans accent rose imposé.</p></div><div className="grid grid-cols-5 gap-2">{[{name:"Violet OG",color:"#a78bfa"},{name:"Bleu glacier",color:"#65a9ff"},{name:"Turquoise",color:"#57c5d8"},{name:"Vert",color:"#75c99a"},{name:"Argent",color:"#aeb8c7"}].map((item)=><button key={item.color} onClick={()=>setAccentColor(item.color)} aria-label={item.name} title={item.name} aria-pressed={accentColor===item.color} className={`flex min-w-0 flex-col items-center gap-1.5 rounded-xl border p-2 ${accentColor===item.color?"border-white/70 bg-white/10":"border-white/10 bg-white/[.025]"}`}><span className="h-7 w-7 rounded-full border border-white/20" style={{background:item.color}}/><span className="text-center text-[8px] font-bold text-[#c8d0dc]">{item.name}</span></button>)}</div><label className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.03] p-3 text-[10px] font-bold text-[#c8d0dc]">Couleur personnalisée<input type="color" aria-label="Couleur d’accent personnalisée" value={accentColor} onChange={(event)=>setAccentColor(event.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-white/20 bg-transparent p-1"/></label><p className="mt-2 text-[9px] leading-4 text-[#8f9bae]">Contraste de l’accent sur la surface principale : {accentContrastRatio.toFixed(2)}:1. {accentContrastRatio < 3 ? "Cette teinte peut être trop discrète pour les petits éléments ; choisis une teinte plus contrastée." : "La lisibilité des éléments d’accent est satisfaisante pour les repères graphiques."}</p></div>
        <div className="relative mb-3 rounded-[22px] border border-white/8 bg-[#10151e] p-4"><div className="mb-3"><p className="text-sm font-extrabold text-[#e8ecf4]">Navigation en verre</p><p className="mt-1 text-[10px] text-[#8f9bae]">Ajuste la transparence et le flou de la barre flottante.</p></div><label className="block text-[10px] font-bold text-[#b9c3d1]">Transparence · {navGlassOpacity}%<input type="range" min="38" max="88" step="2" value={navGlassOpacity} onChange={(event)=>setNavGlassOpacity(Number(event.target.value))} className="mt-2 w-full accent-violet-400"/></label><label className="mt-4 block text-[10px] font-bold text-[#b9c3d1]">Flou du verre · {navGlassBlur}px<input type="range" min="12" max="40" step="2" value={navGlassBlur} onChange={(event)=>setNavGlassBlur(Number(event.target.value))} className="mt-2 w-full accent-violet-400"/></label><div className="mt-3 rounded-2xl border border-white/15 px-4 py-3 text-center text-[10px] font-extrabold text-white" style={{background:`rgba(20,24,32,${navGlassOpacity/100})`,backdropFilter:`blur(${navGlassBlur}px)`,WebkitBackdropFilter:`blur(${navGlassBlur}px)`}}>Aperçu de la barre · GLASS</div></div>
        <div className="relative mb-3 rounded-[22px] border border-white/8 bg-[#10151e] p-4"><div className="mb-3"><p className="text-sm font-extrabold text-[#e8ecf4]">Palette complète</p><p className="mt-1 text-[10px] text-[#8f9bae]">Ajuste les surfaces, textes, icônes, boutons, séparateurs et états actifs. L'aperçu se met à jour immédiatement.</p></div><div className="grid grid-cols-2 gap-3">{[{key:"page",label:"Fond général"},{key:"surface",label:"Cartes"},{key:"raised",label:"Panneaux et menus"},{key:"text",label:"Texte principal"},{key:"muted",label:"Texte secondaire"},{key:"border",label:"Bordures"},{key:"icon",label:"Icônes"},{key:"button",label:"Fond des boutons"},{key:"buttonText",label:"Texte des boutons"},{key:"active",label:"Éléments actifs"},{key:"separator",label:"Séparateurs"}].map(item=><label key={item.key} className="flex items-center gap-2 text-[10px] font-bold text-[#b9c3d1]"><input type="color" value={appearancePalette[item.key] || DEFAULT_APPEARANCE_PALETTE[item.key]} onChange={event=>{setAppearancePalette(current=>({...current,[item.key]:event.target.value.toUpperCase()}));setAppearancePaletteEnabled(true);}} className="h-9 w-10 cursor-pointer rounded-lg border border-white/10 bg-transparent p-0.5"/><span>{item.label}<small className="block font-normal text-[#7f8b9e]">{appearancePalette[item.key] || DEFAULT_APPEARANCE_PALETTE[item.key]}</small></span></label>)}</div><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="rounded-xl border p-3 text-[10px] font-bold" style={{background:appearancePalette.surface,color:appearancePalette.text,borderColor:appearancePalette.border}}>Aperçu SOCIALITY · Aa <span className="ml-2 rounded-lg px-2 py-1" style={{background:appearancePalette.button,color:appearancePalette.buttonText}}>Action</span><span className="ml-2" style={{color:appearancePalette.active}}>Actif</span></span><button onClick={()=>{setAppearancePalette(DEFAULT_APPEARANCE_PALETTE);setAppearancePaletteEnabled(false);}} className="rounded-full border border-white/10 px-3 py-2 text-[9px] font-bold text-[#aeb8c7]">Réinitialiser la palette</button></div></div>
        <div className="relative mb-3 rounded-[22px] border border-white/8 bg-[#10151e] p-4"><p className="text-sm font-extrabold text-[#e8ecf4]">Typographie</p><p className="mt-1 text-[10px] text-[#8f9bae]">Choisis le caractère général des textes.</p><div className="mt-3 grid grid-cols-3 gap-2">{[{id:"system",label:"Système",css:"font-sans"},{id:"rounded",label:"Arrondie",css:"font-sans tracking-wide"},{id:"editorial",label:"Éditoriale",css:"font-serif"}].map((item)=><button key={item.id} onClick={()=>setFontStyle(item.id)} aria-pressed={fontStyle===item.id} className={`rounded-xl border px-2 py-3 text-[10px] font-bold ${fontStyle===item.id?"border-white/60 bg-white/10 text-white":"border-white/10 bg-white/[.025] text-[#aeb8c7]"} ${item.css}`}>{item.label}</button>)}</div><label className="mt-4 block text-[10px] font-bold text-[#b9c3d1]">Famille typographique<select value={fontFamily} onChange={event=>setFontFamily(event.target.value)} className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#171c26] px-3 py-2.5 text-xs text-white"><option value="manrope">Manrope / moderne</option><option value="system">Système</option><option value="arial">Arial</option><option value="editorial">Georgia / éditoriale</option><option value="mono">Monospace</option></select></label><label className="mt-3 block text-[10px] font-bold text-[#b9c3d1]">Échelle du texte · {fontScale}%<input type="range" min="90" max="115" step="1" value={fontScale} onChange={event=>setFontScale(Number(event.target.value))} className="mt-2 w-full accent-violet-400"/></label></div>
        <div className="relative mb-3 rounded-[22px] border border-white/8 bg-[#10151e] p-4"><p className="text-sm font-extrabold text-[#e8ecf4]">Densité de l'interface</p><p className="mt-1 text-[10px] text-[#8f9bae]">Choisis la quantité d'espace entre les éléments.</p><div className="mt-3 grid grid-cols-3 gap-2">{[{id:"compact",label:"Compacte"},{id:"comfortable",label:"Équilibrée"},{id:"spacious",label:"Aérée"}].map((item)=><button key={item.id} onClick={()=>setUiDensity(item.id)} aria-pressed={uiDensity===item.id} className={`rounded-xl border px-2 py-3 text-[10px] font-bold ${uiDensity===item.id?"border-white/60 bg-white/10 text-white":"border-white/10 bg-white/[.025] text-[#aeb8c7]"}`}>{item.label}</button>)}</div><label className="mt-4 block text-[10px] font-bold text-[#b9c3d1]">Arrondi des cartes · {cardRadius}px<input type="range" min="14" max="30" step="2" value={cardRadius} onChange={(event)=>setCardRadius(Number(event.target.value))} className="mt-2 w-full accent-violet-400"/></label><label className="mt-3 block text-[10px] font-bold text-[#b9c3d1]">Arrondi des boutons · {buttonRadius}px<input type="range" min="0" max="24" step="2" value={buttonRadius} onChange={event=>setButtonRadius(Number(event.target.value))} className="mt-2 w-full accent-violet-400"/></label><div className="mt-3 grid grid-cols-2 gap-2"><div className="rounded-xl border border-white/20 bg-white/5 p-3 text-center text-[10px] text-white" style={{borderRadius:`${cardRadius}px`}}>Aperçu carte</div><div className="rounded-xl border border-white/20 bg-white/5 p-3 text-center text-[10px] text-white" style={{borderRadius:`${cardRadius}px`}}>Aperçu bloc</div></div></div>
        <div className="relative rounded-[22px] border border-white/8 bg-[#10151e] p-4"><div className="flex items-center justify-between"><div><p className="text-sm font-extrabold text-[#e8ecf4]">Bordure LED</p><p className="mt-1 text-[10px] text-[#8f9bae]">Un halo discret sur les bords de l'écran.</p></div><button type="button" role="switch" aria-checked={ledEnabled} onClick={() => setLedEnabled((value) => !value)} className={`relative h-7 w-12 rounded-full transition ${ledEnabled ? "bg-[#a78bfa]" : "bg-[#3b4352]"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${ledEnabled ? "left-6" : "left-1"}`}/></button></div>
          <div className="mt-5"><p className="mb-3 text-[10px] font-bold uppercase tracking-[.13em] text-[#8f9bae]">Couleur de lumière</p><div className="flex flex-wrap gap-2">{[{name:"Violet néon",color:"#9b7bff"},{name:"Bleu glacier",color:"#55c9ff"},{name:"Turquoise clair",color:"#57c5d8"},{name:"Vert laser",color:"#55e6b5"},{name:"Blanc froid",color:"#d7e4ff"}].map((choice) => <button key={choice.color} onClick={() => setLedColor(choice.color)} title={choice.name} aria-label={choice.name} aria-pressed={ledColor === choice.color} className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition ${ledColor === choice.color ? "border-white scale-110" : "border-white/10 hover:border-white/40"}`} style={{background:choice.color,boxShadow:ledColor === choice.color ? `0 0 20px ${choice.color}99` : "none"}}><span className={`h-2 w-2 rounded-full bg-[#10151e] ${ledColor === choice.color ? "opacity-100" : "opacity-0"}`}/></button>)}</div><p className="mt-2 text-[10px] text-[#8491a5]">{({"#9b7bff":"Violet néon","#55c9ff":"Bleu glacier","#57c5d8":"Turquoise clair","#55e6b5":"Vert laser","#d7e4ff":"Blanc froid"})[ledColor] || "Couleur personnalisée"}</p></div>
          <div className="mt-5"><p className="mb-2 text-[10px] font-bold uppercase tracking-[.13em] text-[#8f9bae]">Intensité</p><div className="grid grid-cols-3 gap-2">{[{id:"soft",label:"Discrète"},{id:"medium",label:"Équilibrée"},{id:"strong",label:"Intense"}].map((item) => <button key={item.id} onClick={() => setLedIntensity(item.id)} className={`rounded-xl border px-3 py-2.5 text-[10px] font-bold transition ${ledIntensity === item.id ? "border-[#a78bfa]/60 bg-[#a78bfa]/15 text-[#d6caff]" : "border-white/10 bg-white/[.03] text-[#9aa6b7] hover:bg-white/[.06]"}`}>{item.label}</button>)}</div></div>
          <div className="mt-5 rounded-[18px] border border-white/10 bg-white/[.025] p-3"><div className="flex items-center justify-between gap-3"><div><p className="text-[11px] font-extrabold text-[#e8ecf4]">Visage expressif d'ALGO</p><p className="mt-1 text-[9px] text-[#8f9bae]">Réactions liées aux actions réelles dans l'application.</p></div><button type="button" role="switch" aria-checked={algoFaceEnabled} onClick={() => setAlgoFaceEnabled(value => !value)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${algoFaceEnabled ? "bg-[#a78bfa]" : "bg-[#3b4352]"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${algoFaceEnabled ? "left-6" : "left-1"}`}/></button></div><div className="mt-3 flex items-center gap-3 rounded-xl bg-black/10 p-3"><AlgoFace expression={algoFaceEnabled ? algoFaceMood : "neutral"} color={ledColor} enabled={ledEnabled && algoFaceEnabled} motion={algoFaceMotion} tone={resolvedTheme} className="h-12 w-12"/><div className="min-w-0 flex-1"><p className="text-[10px] font-bold text-[#e8ecf4]">{algoFaceEnabled ? ({morning:"Bien réveillé",idle:"Au calme",evening:"Détendu",sleep:"En veille",happy:"Content de te voir",writing:"Je te lis",thinking:"Je réfléchis",speaking:"Je réponds",satisfied:"Réponse terminée",confused:"Petit souci",neutral:"Expression neutre",surprise:"Surpris",curious:"Curieux",excited:"Enthousiaste",astonished:"Étonné",proud:"Fier",welcome:"Bienvenue",sad:"À l’écoute"}[algoFaceMood] || "ALGO" ) : "Visage neutre"}</p><p className="mt-1 text-[9px] text-[#8f9bae]">{ledEnabled ? "Éclairage synchronisé avec la couleur LED." : "LED désactivée · visage sans halo."}</p></div></div><div className="sociality-algo-expression-palette mt-3 rounded-2xl border border-white/10 bg-white/[.025] p-3"><div className="mb-2 flex items-center justify-between gap-2"><div><p className="text-[10px] font-extrabold text-[#e8ecf4]">Palette d'expressions ALGO</p><p className="mt-0.5 text-[8px] text-[#8f9bae]">Choisis son expression de repos. Ses réactions restent automatiques pendant les actions.</p></div><span className="rounded-full bg-white/5 px-2 py-1 text-[8px] font-bold text-[#9aa6b7]">{algoFacePresets.length} styles</span></div><div className="grid grid-cols-3 gap-1.5">{algoFacePresets.map((preset) => <button key={preset.id} type="button" onClick={() => { setAlgoFacePreset(preset.id); setAlgoFaceExpression("idle"); }} aria-pressed={algoFacePreset === preset.id} title={preset.hint} className={`sociality-algo-expression-choice flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center transition ${algoFacePreset === preset.id ? "is-active border-[#a78bfa]/60 bg-[#a78bfa]/15 text-white" : "border-white/10 bg-white/[.025] text-[#b8c1cf] hover:border-[#65c2c5]/50 hover:bg-white/[.06]"}`}><span className="text-[13px] font-bold leading-none">{preset.face}</span><span className="text-[8px] font-extrabold">{preset.label}</span></button>)}</div></div><label className="mt-3 block text-[9px] font-bold text-[#9aa6b7]">Animations<select value={algoFaceMotion} onChange={event=>setAlgoFaceMotion(event.target.value)} className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#171c26] px-3 py-2.5 text-[10px] text-white"><option value="normal">Naturelles</option><option value="reduced">Réduites</option><option value="off">Désactivées</option></select></label></div>
          <div className="mt-5 overflow-hidden rounded-[16px] border border-white/10 p-3"><div className="mb-2 flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{background:ledColor,boxShadow:`0 0 12px ${ledColor}`}}/><span className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#93a0b3]">Aperçu de ton ambiance</span></div><div className="relative h-20 overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(135deg,#171c26,#0b0f16)]"><div className="absolute inset-0 rounded-xl" style={{boxShadow:`inset 0 0 18px ${ledEnabled ? ledColor + "55" : "transparent"},inset 0 0 55px ${ledEnabled ? ledColor + "22" : "transparent"}`,border:`1px solid ${ledEnabled ? ledColor + "88" : "#353d49"}`}}/><div className="absolute inset-x-0 bottom-0 h-px" style={{background:ledEnabled ? `linear-gradient(90deg,transparent,${ledColor},transparent)` : "#353d49"}}/><div className="absolute inset-0 flex items-center justify-center"><span className="text-[10px] font-black tracking-[.2em] text-[#dce2ee]">SOCIALITY <span style={{color:ledColor}}>✦</span></span></div></div></div>
        </div><div className="relative mt-4 flex items-center justify-between gap-3"><button onClick={() => { setLedColor("#d7e4ff"); setLedIntensity("medium"); setLedEnabled(true); setAccentColor("#a78bfa"); setNavGlassOpacity(64); setNavGlassBlur(28); setUiDensity("comfortable"); setFontStyle("system"); setFontFamily("manrope"); setFontScale(100); setButtonRadius(14); setAppearancePalette(DEFAULT_APPEARANCE_PALETTE); setAppearancePaletteEnabled(false); setWallpaperAdjustments(DEFAULT_WALLPAPER_ADJUSTMENTS); setCardRadius(22); }} className="rounded-full px-3 py-2 text-[10px] font-bold text-[#8f9bae] hover:bg-white/5">Réinitialiser</button><button onClick={() => { setModal(""); notify(serverAuthStatus === "authenticated" ? "Tes réglages sont enregistrés et synchronisés avec ton compte." : "Réglages appliqués localement. Connecte-toi pour les synchroniser."); }} className="rounded-full bg-[#a78bfa] px-5 py-2.5 text-xs font-black text-[#100e18] shadow-[0_0_24px_rgba(167,139,250,.28)] transition hover:bg-[#c0adff]">Appliquer</button></div></div></div>}

      {modal === "create-hub" && <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/65 p-3 backdrop-blur-md sm:items-center" onClick={()=>setModal("")}><section role="dialog" aria-modal="true" aria-labelledby="create-hub-title" onClick={event=>event.stopPropagation()} className="w-full max-w-[480px] overflow-hidden rounded-[28px] border border-white/15 bg-[#111214] p-4 text-white shadow-[0_28px_100px_rgba(0,0,0,.55)] sm:p-5"><div className="mb-4 flex items-center justify-between"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-white/45">SOCIALITY CREATE</p><h2 id="create-hub-title" className="mt-1 text-lg font-black">Qu'est-ce qu'on crée ?</h2></div><button onClick={()=>setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[.08] text-white/70" aria-label="Fermer"><Icon name="close" size={17}/></button></div><button onClick={()=>{setModal("");openVideoStudio();}} className="mb-2 flex w-full items-center gap-3 rounded-2xl border border-white/15 bg-[linear-gradient(110deg,#24212d,#141417)] p-4 text-left transition hover:border-white/35"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-black"><Icon name="videoCamera" size={22}/></span><span className="min-w-0 flex-1"><b className="block text-sm">Vidéo / Réel</b><small className="mt-1 block text-[10px] text-white/55">Ouvrir le studio de création vidéo.</small></span><Icon name="arrow" size={17} className="text-white/55"/></button><div className="grid grid-cols-2 gap-2"><button onClick={()=>{setModal("");openPhotoPost();}} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[.05] p-3 text-left transition hover:bg-white/[.09]"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10"><Icon name="image" size={19}/></span><span><b className="block text-xs">Publication</b><small className="text-[9px] text-white/50">Photo ou texte</small></span></button><button onClick={()=>{setModal("");setStoryText("");setStoryMedia(null);setModal("story");}} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[.05] p-3 text-left transition hover:bg-white/[.09]"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10"><Icon name="layers" size={19}/></span><span><b className="block text-xs">Story</b><small className="text-[9px] text-white/50">Format 9:16</small></span></button></div></section></div>}

      {modal === "create" && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-2.5 backdrop-blur-md sm:p-4" onClick={() => setModal("")}>
        <section role="dialog" aria-modal="true" aria-label="Nouvelle publication" onClick={(event) => event.stopPropagation()} className="flex h-[min(94dvh,900px)] max-h-[calc(100dvh-20px)] min-h-0 w-full max-w-[720px] flex-col overflow-hidden rounded-[26px] border border-white/10 bg-[#171c26] text-white shadow-[0_28px_100px_rgba(0,0,0,.6)]">
          <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
            <div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[#b9a6ee]">CREATOR SPACE · PUBLICATION</p><h2 className="mt-0.5 text-base font-black">Nouvelle publication</h2><p className="mt-0.5 text-[10px] text-[#9daabc]">Photo, texte ou carrousel.</p></div>
            <button onClick={() => setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[.06] text-[#aab5c5] transition hover:bg-white/10 hover:text-white" aria-label="Fermer"><Icon name="close" size={18}/></button>
          </header>
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-3"><Avatar person={profile}/><div className="min-w-0"><p className="text-sm font-extrabold">{profile.name}</p><p className="text-[10px] text-[#9daabc]">Prévisualisation de ta publication</p></div><span className="ml-auto rounded-full border border-white/10 bg-white/[.04] px-3 py-1.5 text-[9px] font-bold text-white/55">{draftAudience}</span></div>
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} autoFocus placeholder="Qu'as-tu envie de partager ?" className="min-h-[105px] w-full resize-y rounded-2xl border border-white/[.07] bg-[#1c222d] p-4 text-sm leading-6 outline-none placeholder:text-[#9ba8ba] focus:border-[#8f79c4] focus:ring-2 focus:ring-violet-300/20" />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select value={draftCategory} onChange={(event) => setDraftCategory(event.target.value)} className="rounded-xl border border-[#333946] bg-[#171c26] px-3 py-2.5 text-xs font-bold text-[#c4cad7] outline-none"><option>Lifestyle</option><option>Créativité</option><option>Technologie</option><option>Gaming</option><option>Sport</option><option>Musique</option><option>Voyage</option></select>
              <label htmlFor="sociality-post-media-input" className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#8069b4]/30 bg-[#2b2442] px-3 py-2.5 text-xs font-extrabold text-[#cbbaff] transition hover:bg-[#352b50]"><Icon name="image" size={16}/> Ajouter des médias <span className="text-[9px] font-semibold text-white/45">(6 max)</span></label>
              <input id="sociality-post-media-input" type="file" multiple accept="image/*,video/*" className="sr-only" onChange={chooseMedia}/>
            </div>
            {(draftMediaList.length ? draftMediaList : (draftMedia ? [draftMedia] : [])).length > 0 && <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(draftMediaList.length ? draftMediaList : (draftMedia ? [draftMedia] : [])).map((item,index) => <div key={`${item.name || "media"}-${index}`} className="group relative overflow-hidden rounded-2xl border border-white/10 bg-black/40">
                {item.type?.startsWith("video/") ? <video src={item.url} controls playsInline className="h-36 w-full object-cover sm:h-44"/> : <img src={item.url} alt={item.name || `Média ${index+1}`} className="h-36 w-full object-cover sm:h-44"/>}
                <div className="flex items-center justify-between gap-2 px-2.5 py-2"><span className="min-w-0 truncate text-[9px] text-white/60">{item.name || `Média ${index+1}`}</span><button type="button" onClick={() => { const list = draftMediaList.length ? draftMediaList : (draftMedia ? [draftMedia] : []); const next = list.filter((_,i)=>i!==index); if (item.url?.startsWith("blob:")) URL.revokeObjectURL(item.url); setDraftMediaList(next); setDraftMedia(next[0] || null); }} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-red-500/20 hover:text-red-200" aria-label={`Retirer le média ${index+1}`}><Icon name="close" size={13}/></button></div>
              </div>)}
            </div>}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2"><input value={draftTags} onChange={(event) => setDraftTags(event.target.value)} placeholder="Hashtags, mots-clés" className="min-w-0 rounded-xl border border-[#343b48] bg-[#1c222d] px-3 py-3 text-xs outline-none focus:border-[#8f79c4]"/><input value={draftMentions} onChange={(event) => setDraftMentions(event.target.value)} placeholder="Mentions (@compte)" className="min-w-0 rounded-xl border border-[#343b48] bg-[#1c222d] px-3 py-3 text-xs outline-none focus:border-[#8f79c4]"/></div>
            <input value={draftLocation} onChange={(event) => setDraftLocation(event.target.value)} placeholder="Lieu (facultatif)" className="mt-2 w-full rounded-xl border border-[#343b48] bg-[#1c222d] px-3 py-3 text-xs outline-none focus:border-[#8f79c4]"/>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2"><select value={draftAudience} onChange={(event) => setDraftAudience(event.target.value)} className="min-w-0 rounded-xl border border-[#343b48] bg-[#1c222d] px-3 py-3 text-xs"><option>Public</option><option>Abonnés</option><option>Amis proches</option><option>Privé</option></select><input value={draftPollQuestion} onChange={(event) => setDraftPollQuestion(event.target.value)} placeholder="Question du sondage (facultatif)" className="min-w-0 rounded-xl border border-[#343b48] bg-[#1c222d] px-3 py-3 text-xs outline-none"/></div>
            {draftPollQuestion.trim() && <input value={draftPollOptions} onChange={(event) => setDraftPollOptions(event.target.value)} placeholder="Options séparées par des virgules" className="mt-2 w-full rounded-xl border border-[#343b48] bg-[#1c222d] px-3 py-3 text-xs outline-none"/>}
          </div>
          <footer className="relative z-20 shrink-0 border-t border-white/10 bg-[#121722] px-4 py-3.5 shadow-[0_-12px_28px_rgba(0,0,0,.2)] sm:px-5">
            <div className="grid grid-cols-[1fr_1fr] gap-2 sm:grid-cols-[1fr_1fr_1.15fr]">
              <button onClick={saveDraft} className="rounded-xl border border-white/10 bg-white/[.045] px-3 py-3 text-[10px] font-bold text-[#c8c1d9] transition hover:bg-white/[.08]">Enregistrer brouillon</button>
              <button onClick={() => { setDraftScheduleAt(new Date(Date.now()+3600000).toISOString().slice(0,16)); setModal("schedule-post"); }} className="rounded-xl border border-white/10 bg-white/[.045] px-3 py-3 text-[10px] font-bold text-[#c8c1d9] transition hover:bg-white/[.08]">Programmer</button>
              <button onClick={publishPost} disabled={postPublishing} aria-live="polite" className="col-span-2 rounded-xl bg-gradient-to-r from-[#a78bfa] to-[#8464e8] px-4 py-3 text-xs font-black text-white shadow-[0_8px_24px_rgba(132,100,232,.25)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60 sm:col-span-1">{postPublishing ? "Publication en cours…" : editingPostId ? "Enregistrer" : "Publier la photo"}</button>
            </div>
          </footer>
        </section>
      </div>}
      {modal === "story" && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#05070b]/90 p-2 backdrop-blur-md sm:p-4" onClick={() => setModal("")}><section onClick={(event)=>event.stopPropagation()} className="flex h-[min(94dvh,900px)] w-full max-w-[1180px] flex-col overflow-hidden rounded-[26px] border border-white/10 bg-[#171923] text-white shadow-[0_28px_100px_rgba(0,0,0,.65)]"><header className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-5"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-[#cbbaff]">CREATOR SPACE · STORIES</p><h2 className="mt-0.5 text-base font-black">Studio Story</h2></div><button onClick={()=>setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icon name="close" size={18}/></button></header><div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,auto)_minmax(0,1fr)] overflow-hidden md:grid-cols-[minmax(0,1fr)_390px] md:grid-rows-1"><div className="relative flex min-h-[min(38dvh,380px)] items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(103,85,151,.22),transparent_62%),linear-gradient(145deg,#101521,#090c13)] p-3 sm:p-5 md:min-h-0"><div className="relative flex h-[min(36dvh,360px)] aspect-[9/16] max-w-full shrink-0 flex-col overflow-hidden rounded-[27px] border-[5px] border-[#252b39] bg-[#090b11] shadow-[0_22px_65px_rgba(0,0,0,.62)] ring-1 ring-white/15 md:h-[min(72dvh,670px)]" style={{background:storyMedia?"#090b11":storyBackground}}>{storyMedia?.url && (storyMedia.type?.startsWith("video/")?<video src={storyMedia.url} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover"/>:<img src={storyMedia.url} alt="Aperçu de story" className="absolute inset-0 h-full w-full object-cover"/>)}<div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/30"/><div className="relative flex items-center gap-2 p-3"><Avatar person={profile} size="h-8 w-8"/><div className="min-w-0"><b className="block text-[10px] text-white">{profile.name}</b><small className="text-[8px] text-white/75">À l'instant</small></div><span className="ml-auto rounded-full bg-black/30 px-2 py-1 text-[8px] text-white/80">Aperçu</span></div><div className={`relative flex flex-1 flex-col px-5 ${storyTextPosition==="top"?"justify-start pt-12":storyTextPosition==="bottom"?"justify-end pb-12":"justify-center"}`}><p className={`w-full break-words text-2xl leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,.65)] ${storyTextFont==="serif"?"font-serif":storyTextFont==="light"?"font-light":storyTextFont==="mono"?"font-mono font-bold":"font-black"}`} style={{color:storyTextColor,textAlign:storyTextAlign}}>{storyText || "Ton moment commence ici ✨"}</p>{storyInteractiveType!=="none"&&<div className="mx-1 mt-4 rounded-xl border border-white/30 bg-black/35 p-3 text-white backdrop-blur"><b className="block text-center text-[10px]">{storyInteractivePrompt||"Ta question apparaîtra ici"}</b>{["poll","quiz"].includes(storyInteractiveType)&&storyInteractiveOptions.filter((option)=>String(option||"").trim()).slice(0,4).map((option,index)=><span key={`${index}-${option}`} className="mt-1.5 block rounded-lg border border-white/30 bg-white/10 px-2 py-1.5 text-center text-[9px]">{option}</span>)}{storyInteractiveType==="question"&&<span className="mt-2 block rounded-lg border border-white/30 bg-white/10 px-2 py-2 text-center text-[9px]">Écris ta réponse…</span>}{storyInteractiveType==="link"&&<span className="mt-2 block rounded-lg bg-white px-2 py-2 text-center text-[9px] font-black text-black">{storyInteractiveLinkLabel||"Ouvrir le lien"} ↗</span>}</div>}{storyAudio?.url&&<audio src={storyAudio.url} controls className="relative mx-3 mb-2 w-[calc(100%-24px)]"/>}</div><div className="relative flex items-center gap-2 p-3"><span className="flex-1 rounded-full border border-white/45 bg-black/20 px-3 py-2 text-[9px] text-white/80">Envoyer un message…</span><Icon name="heart" size={18}/><Icon name="send" size={17}/></div></div></div><aside className="flex min-h-0 flex-col overflow-hidden border-t border-white/10 bg-[#131722] md:border-l md:border-t-0">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4"><div className="rounded-2xl bg-white/[.04] p-3"><div className="mb-2 flex items-center justify-between"><b className="text-[11px]">Média</b><span className="text-[9px] text-white/40">JPG, PNG, WebP, MP4, MOV, WebM · 50 Mo</span></div><label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/[.04] px-3 py-3 text-[10px] font-bold text-white/80 hover:bg-white/[.08]"><Icon name="image" size={16}/> {storyMedia?"Remplacer le média":"Importer depuis l'appareil"}<input type="file" accept="image/*,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov" className="hidden" onChange={(event)=>{const input=event.target;const file=input.files?.[0];input.value="";if(!file)return;const ext=String(file.name||"").toLowerCase().split(".").pop();const extType=({jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",mp4:"video/mp4",webm:"video/webm",mov:"video/quicktime"})[ext]||"";const type=["image/jpeg","image/png","image/webp","video/mp4","video/webm","video/quicktime"].includes(file.type)?file.type:extType;if(!type){notify("Formats acceptés : JPG, PNG, WebP, MP4, WebM et MOV.");return;}if(file.size>50*1024*1024){notify("50 Mo maximum par média de story.");return;}if(storyMedia?.url)URL.revokeObjectURL(storyMedia.url);const normalized=file.type===type?file:new File([file],file.name||"story-media",{type});setStoryMedia({url:URL.createObjectURL(normalized),type,name:file.name||"story-media",file:normalized});}}/></label><label className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/[.04] px-3 py-3 text-[10px] font-bold text-white/80 hover:bg-white/[.08]">♫ {storyAudio?`Audio : ${storyAudio.name}`:"Ajouter une musique ou un audio personnel"}<input type="file" accept="audio/mpeg,audio/mp4,audio/m4a,audio/x-m4a,audio/ogg,audio/webm,audio/wav,audio/x-wav" className="hidden" onChange={(event)=>{const file=event.target.files?.[0];event.target.value="";if(!file)return;const allowed=["audio/mpeg","audio/mp4","audio/m4a","audio/x-m4a","audio/ogg","audio/webm","audio/wav","audio/x-wav"].includes(file.type);if(!allowed){notify("Formats audio acceptés : MP3, M4A, OGG, WebM et WAV.");return;}if(file.size>15*1024*1024){notify("15 Mo maximum pour l'audio de story.");return;}if(storyAudio?.url)URL.revokeObjectURL(storyAudio.url);setStoryAudio({url:URL.createObjectURL(file),type:file.type,name:file.name,file});}}/></label>{storyAudio?.url&&<div className="mt-2 rounded-xl bg-white/5 p-2"><audio src={storyAudio.url} controls className="w-full"/><button onClick={()=>{URL.revokeObjectURL(storyAudio.url);setStoryAudio(null);}} className="mt-1 text-[9px] font-bold text-red-300">Retirer l'audio</button></div>}<textarea value={storyText} onChange={(event)=>setStoryText(event.target.value)} maxLength={220} placeholder="Écris quelque chose…" className="mt-3 min-h-20 w-full resize-none rounded-xl bg-[#242936] p-3 text-xs leading-5 outline-none focus:ring-2 focus:ring-violet-300"/><div className="mt-2 flex flex-wrap gap-1.5">{["✨","🔥","💜","😂","📍","🎵","🤍"].map((emoji)=><button key={emoji} onClick={()=>setStoryText((current)=>`${current}${current?" ":""}${emoji}`)} className="rounded-lg bg-white/10 px-2 py-1.5 text-sm">{emoji}</button>)}</div></div><div className="rounded-2xl bg-white/[.04] p-3"><b className="text-[11px]">Style du texte</b><div className="mt-2 grid grid-cols-4 gap-1.5">{[{value:"bold",label:"Fort"},{value:"light",label:"Fin"},{value:"serif",label:"Serif"},{value:"mono",label:"Mono"}].map((item)=><button key={item.value} onClick={()=>setStoryTextFont(item.value)} className={`rounded-lg px-2 py-2 text-[9px] font-bold ${storyTextFont===item.value?"bg-[#a78bfa] text-white":"bg-white/10 text-white/65"}`}>{item.label}</button>)}</div><div className="mt-3 flex items-center justify-between gap-2"><span className="text-[10px] text-white/65">Couleur</span><div className="flex gap-2">{["#ffffff","#e8e8e8","#bdbdbd","#777777","#333333","#171923"].map((color)=><button key={color} onClick={()=>setStoryTextColor(color)} aria-label={`Couleur ${color}`} className={`h-6 w-6 rounded-full border-2 ${storyTextColor===color?"border-[#a78bfa] ring-2 ring-[#a78bfa]/30":"border-white/30"}`} style={{background:color}}/>)}</div></div><div className="mt-3 grid grid-cols-2 gap-2"><label className="text-[9px] text-white/55">Position<select value={storyTextPosition} onChange={(event)=>setStoryTextPosition(event.target.value)} className="mt-1 w-full rounded-lg bg-[#242936] p-2 text-[10px] text-white"><option value="top">En haut</option><option value="center">Centre</option><option value="bottom">En bas</option></select></label><label className="text-[9px] text-white/55">Alignement<select value={storyTextAlign} onChange={(event)=>setStoryTextAlign(event.target.value)} className="mt-1 w-full rounded-lg bg-[#242936] p-2 text-[10px] text-white"><option value="left">Gauche</option><option value="center">Centre</option><option value="right">Droite</option></select></label></div><div className="mt-3"><span className="text-[9px] text-white/55">Arrière-plan</span><div className="mt-1.5 grid grid-cols-4 gap-2">{["linear-gradient(145deg,#080808,#262626 55%,#555555)","linear-gradient(145deg,#111111,#444444,#888888)","linear-gradient(145deg,#202020,#666666,#bdbdbd)","linear-gradient(145deg,#f5f5f5,#d8d8d8,#888888)"].map((gradient,index)=><button key={index} onClick={()=>{setStoryBackground(gradient);setStoryMedia(null);}} aria-label={`Fond ${index+1}`} className="h-8 rounded-lg border border-white/20" style={{background:gradient}}/>)}</div></div></div><div className="rounded-2xl bg-white/[.04] p-3"><b className="text-[11px]">Sticker interactif</b><select value={storyInteractiveType} onChange={(event)=>setStoryInteractiveType(event.target.value)} className="mt-2 w-full rounded-xl bg-[#242936] p-3 text-xs text-white"><option value="none">Aucun sticker</option><option value="poll">Sondage</option><option value="quiz">Quiz avec bonne réponse</option><option value="question">Boîte à questions</option><option value="link">Lien externe</option></select>{storyInteractiveType!=="none" && <><input value={storyInteractivePrompt} onChange={(event)=>setStoryInteractivePrompt(event.target.value)} maxLength={110} placeholder="Pose ta question…" className="mt-2 w-full rounded-xl bg-[#242936] p-3 text-xs text-white outline-none"/>{["poll","quiz"].includes(storyInteractiveType) && [0,1,2,3].map((index)=><input key={`story-option-${index}`} value={storyInteractiveOptions[index]||""} onChange={(event)=>setStoryInteractiveOptions((current)=>{const next=[...current];next[index]=event.target.value;return next;})} maxLength={48} placeholder={`Choix ${index+1}${index<2?" (obligatoire)":" (facultatif)"}`} className="mt-2 w-full rounded-xl bg-[#242936] p-3 text-xs text-white outline-none"/>)}{storyInteractiveType==="link" && <><input value={storyInteractiveLink} onChange={event=>setStoryInteractiveLink(event.target.value)} maxLength={500} type="url" placeholder="https://exemple.com" className="mt-2 w-full rounded-xl bg-[#242936] p-3 text-xs text-white outline-none"/><input value={storyInteractiveLinkLabel} onChange={event=>setStoryInteractiveLinkLabel(event.target.value)} maxLength={36} placeholder="Texte du bouton" className="mt-2 w-full rounded-xl bg-[#242936] p-3 text-xs text-white outline-none"/></>}{storyInteractiveType==="quiz" && <label className="mt-2 block text-[9px] text-white/70">Bonne réponse<select value={storyCorrectOption} onChange={(event)=>setStoryCorrectOption(event.target.value)} className="mt-1 w-full rounded-xl bg-[#242936] p-3 text-xs text-white">{storyInteractiveOptions.map((option,index)=>option?.trim()?<option key={index} value={`option-${index+1}`}>{option}</option>:null)}</select></label>}<p className="mt-2 text-[9px] leading-4 text-white/45">Les réponses sont enregistrées côté serveur. Tu peux modifier ton vote ; les réponses libres sont visibles uniquement par le propriétaire de la story.</p></>}</div><label className="block rounded-2xl bg-white/[.04] p-3 text-[10px] font-bold text-white/70">Audience<select value={storyAudience} onChange={(event)=>setStoryAudience(event.target.value)} className="mt-2 w-full rounded-xl bg-[#242936] p-3 text-xs text-white"><option>Abonnés</option><option>Amis proches</option><option>Public</option></select></label>
            </div>
            <footer className="shrink-0 border-t border-white/10 bg-[#10141d] p-3 sm:p-4">
              <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[9px] text-white/45">Ta story sera visible pendant 24 heures.</span><span className="rounded-full border border-white/10 bg-white/[.04] px-2 py-1 text-[9px] text-white/60">{storyAudience}</span></div>
              <button onClick={publishStory} disabled={storyPublishing} className="w-full rounded-xl bg-gradient-to-r from-[#a78bfa] to-[#8464e8] py-3.5 text-xs font-black text-white shadow-[0_8px_24px_rgba(132,100,232,.25)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60">{storyPublishing ? "Publication en cours…" : "Partager la Story · 24 h"}</button>
            </footer>
          </aside>
        </div>
      </section>
    </div>}
      {modal === "story-view" && activeStory && <div className="sociality-story-view-overlay fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-2.5 backdrop-blur-md sm:p-4" onClick={() => { setModal(""); setActiveStorySequence([]); }}>
        <section role="dialog" aria-modal="true" aria-label={`Story de ${activeStory.name || "membre SOCIALITY"}`} onClick={(event) => event.stopPropagation()} className="relative isolate flex h-[min(90dvh,780px)] w-[min(88vw,438px)] max-w-[calc(100vw-20px)] flex-col overflow-hidden rounded-[28px] border border-white/15 bg-[#090b11] shadow-[0_28px_100px_rgba(0,0,0,.72)] ring-1 ring-white/10" style={{ background: activeStory.media ? "#090b11" : (activeStory.appearance?.background || "linear-gradient(145deg,#111827,#273a63 55%,#5d66a4)") }}>
          {activeStory.media && (activeStory.mediaType === "video"
            ? <video src={activeStory.media} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" />
            : <img src={activeStory.media} alt="Média de la Story" className="absolute inset-0 h-full w-full object-cover" />)}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/55" />
          <div className="relative z-20 mx-4 mt-3 flex h-1 shrink-0 gap-1 overflow-hidden">{activeStorySequence.map((entry, index) => <span key={entry.id} className="h-full flex-1 overflow-hidden rounded-full bg-white/30"><span className={`sociality-story-progress-fill block h-full rounded-full bg-white ${index < activeStoryIndex ? "is-complete" : index === activeStoryIndex ? "is-active" : "is-upcoming"}`}/></span>)}</div>
          <header className="relative z-10 flex shrink-0 items-center gap-2.5 px-4 pb-2 pt-3">
            <button onClick={() => openAccount(activeStory)} className="flex min-w-0 items-center gap-2 text-left">
              <Avatar person={activeStory} size="h-9 w-9" />
              <span className="min-w-0 text-white"><b className="flex items-center gap-1 truncate text-[11px] font-extrabold">{activeStory.nickname || activeStory.name}<IdentityBadgeList identity={activeStory} compact /></b><small className="mt-0.5 block truncate text-[9px] text-white/75">{activeStory.time || "À l'instant"} · {activeStory.audience || "Story récente"}</small></span>
            </button>
            <span className="ml-auto shrink-0 rounded-full bg-black/30 px-2.5 py-1 text-[8px] font-semibold text-white/75 backdrop-blur">{String(activeStory.authorId || activeStory.personId || "") === String(serverUserId) ? `${activeStory.viewsCount || 0} vue(s)` : "SOCIALITY"}</span>
            <button onClick={() => { setModal(""); setActiveStorySequence([]); }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur transition hover:bg-black/55" aria-label="Fermer la Story"><Icon name="close" size={18}/></button>
          </header>
          <div className={`relative z-10 flex min-h-0 flex-1 flex-col px-5 ${activeStory.appearance?.position === "top" ? "justify-start pt-12" : activeStory.appearance?.position === "bottom" ? "justify-end pb-10" : "justify-center"}`}>
            <p className={`w-full break-words text-2xl leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,.72)] ${activeStory.appearance?.font === "serif" ? "font-serif" : activeStory.appearance?.font === "light" ? "font-light" : activeStory.appearance?.font === "mono" ? "font-mono font-bold" : "font-black"}`} style={{ color: activeStory.appearance?.textColor || "#ffffff", textAlign: activeStory.appearance?.align || "center" }}>{activeStory.text || "Ton moment commence ici ✨"}</p>
            {activeStory.interactive?.type === "poll" || activeStory.interactive?.type === "quiz" ? <div className="mx-1 mt-4 max-h-[42%] overflow-y-auto rounded-xl border border-white/30 bg-black/40 p-3 text-left text-white shadow-xl backdrop-blur-md">
              <b className="block text-center text-[11px]">{activeStory.interactive.prompt}</b>
              {(activeStory.interactive.options || []).map((option) => {
                const response = storyResponseState[String(activeStory.id)] || {};
                const total = Object.values(response.counts || {}).reduce((sum, count) => sum + Number(count || 0), 0);
                const count = Number(response.counts?.[option.id] || 0);
                const owner = String(activeStory.authorId || activeStory.personId || "") === String(serverUserId);
                const revealed = Boolean(response.myResponse) || owner;
                const percent = total ? Math.round(count / total * 100) : 0;
                const selected = response.myResponse === option.id;
                const correct = response.correctOptionId === option.id;
                return <button key={option.id} disabled={owner || activeStory.isArchived} onClick={() => void submitStoryResponse(activeStory, option.id)} className={`relative mt-2 flex w-full items-center justify-between overflow-hidden rounded-xl border px-3 py-2.5 text-left text-xs ${selected ? "border-cyan-300 bg-cyan-400/15" : "border-white/20 bg-white/10"} ${revealed && correct ? "ring-1 ring-emerald-300" : ""}`}><span className="relative z-10">{option.label}{revealed && correct ? " ✓" : ""}</span>{revealed && <span className="relative z-10 text-[10px] font-bold">{percent}% · {count}</span>}{revealed && <span className="absolute inset-y-0 left-0 bg-white/15" style={{ width: `${percent}%` }} />}</button>;
              })}
              {storyResponseState[String(activeStory.id)]?.isCorrect !== null && storyResponseState[String(activeStory.id)]?.isCorrect !== undefined && <p className="mt-2 text-center text-[10px] font-bold">{storyResponseState[String(activeStory.id)].isCorrect ? "Bonne réponse !" : "Réponse enregistrée."}</p>}
              {!storyResponseState[String(activeStory.id)]?.myResponse && String(activeStory.authorId || activeStory.personId || "") !== String(serverUserId) && <p className="mt-2 text-center text-[9px] text-white/70">Choisis une réponse pour participer.</p>}
            </div> : null}
            {activeStory.interactive?.type === "link" && <div className="mx-1 mt-4 rounded-xl border border-white/30 bg-black/40 p-3 text-white backdrop-blur-md"><b className="block text-center text-[11px]">{activeStory.interactive.prompt}</b><a href={activeStory.interactive.url} target="_blank" rel="noopener noreferrer" className="mt-2 block rounded-lg bg-white px-3 py-2.5 text-center text-[10px] font-black text-black">{activeStory.interactive.label || "Ouvrir le lien"} ↗</a></div>}
            {activeStory.interactive?.type === "question" && <div className="mx-1 mt-4 max-h-[40%] overflow-y-auto rounded-xl border border-white/30 bg-black/40 p-3 text-left text-white backdrop-blur-md"><b className="block text-center text-[11px]">{activeStory.interactive.prompt}</b>{String(activeStory.authorId || activeStory.personId || "") !== String(serverUserId) && !storyResponseState[String(activeStory.id)]?.myResponse && !activeStory.isArchived && <><textarea value={storyResponseDraft} onChange={(event) => setStoryResponseDraft(event.target.value.slice(0, 400))} maxLength={400} placeholder="Écris ta réponse…" className="mt-2 min-h-16 w-full rounded-lg bg-white/10 p-3 text-xs text-white outline-none placeholder:text-white/55"/><button onClick={() => void submitStoryQuestion(activeStory)} className="mt-2 w-full rounded-lg bg-white px-3 py-2 text-xs font-black text-black">Envoyer ma réponse</button></>}{storyResponseState[String(activeStory.id)]?.myResponse && <p className="mt-2 text-center text-[10px] text-emerald-200">Ta réponse a été envoyée.</p>}{String(activeStory.authorId || activeStory.personId || "") === String(serverUserId) && <div className="mt-2 space-y-2">{(storyResponseState[String(activeStory.id)]?.answers || []).map((answer, index) => <div key={index} className="rounded-lg bg-white/10 p-2"><b className="text-[10px]">{answer.display_name || answer.username || "Membre"}</b><p className="mt-1 text-xs">{answer.answer}</p></div>)}<p className="text-center text-[9px] text-white/65">{storyResponseState[String(activeStory.id)]?.count || 0} réponse(s)</p></div>}</div>}
            {activeStory.audio && <audio src={activeStory.audio} controls className="relative mx-auto mt-3 w-full max-w-[320px] rounded-full" />}
          </div>
          {activeStorySequence.length > 1 && <div className="sociality-story-sequence-controls pointer-events-none absolute inset-x-2 top-[22%] bottom-[22%] z-30 flex items-center justify-between"><button type="button" onClick={() => stepStorySequence(-1)} className="pointer-events-auto flex h-10 w-8 items-center justify-center rounded-full bg-black/20 text-white/90 backdrop-blur-sm" aria-label="Story précédente"><Icon name="arrow" size={16} className="rotate-180"/></button><button type="button" onClick={() => stepStorySequence(1)} className="pointer-events-auto flex h-10 w-8 items-center justify-center rounded-full bg-black/20 text-white/90 backdrop-blur-sm" aria-label="Story suivante"><Icon name="arrow" size={16}/></button></div>}
          <footer className="relative z-10 shrink-0 p-3 pt-2">
            <div className="mb-2 flex items-center gap-2">
              <button onClick={() => createHighlight(activeStory)} className="rounded-full border border-white/25 bg-black/35 px-3 py-2 text-[9px] font-bold text-white backdrop-blur">À la une</button>
              {activeStory.serverBacked && String(activeStory.authorId || activeStory.personId || "") === String(serverUserId) && <button onClick={deleteActiveStory} className="rounded-full border border-white/25 bg-black/35 px-3 py-2 text-[9px] font-bold text-white backdrop-blur">Supprimer</button>}
            </div>
            <div className="flex items-center gap-2 rounded-full border border-white/35 bg-black/30 px-4 py-3 text-[10px] text-white/90 backdrop-blur-md"><span className="min-w-0 flex-1 truncate">Répondre à {activeStory.name}</span><button onClick={() => { const contact = chatContacts.find((person) => person.name === activeStory.name); if (contact) startConversation(contact); else notify("Tu ne peux pas répondre à ta propre story."); }} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white" aria-label="Répondre à la Story"><Icon name="send" size={15}/></button></div>
          </footer>
        </section>
      </div>}
      {modal === "note" && <div className="sociality-note-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm" onClick={() => setModal("")}><div onClick={(event) => event.stopPropagation()} className="sociality-note-modal w-full max-w-[390px] rounded-[25px] border border-white/10 bg-[#111419] p-5 text-white shadow-2xl"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-black">Ta note</h2><p className="mt-1 text-xs text-[#9daabc]">Une pensée courte visible dans ta messagerie pendant 24 h.</p></div><button onClick={() => setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#222934]"><Icon name="close" size={18}/></button></div><textarea maxLength={60} value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Quoi de neuf ?" className="min-h-28 w-full resize-none rounded-2xl bg-[#1c222d] p-4 text-sm outline-none focus:ring-2 focus:ring-violet-100"/><div className="mt-2 flex items-center justify-between"><span className="text-[10px] text-[#9daabc]">Visible pendant 24 h</span><span className="text-[10px] font-bold text-[#9daabc]">{noteDraft.length}/60</span></div><button onClick={publishNote} disabled={!noteDraft.trim()} className="mt-4 w-full rounded-full bg-[#a78bfa] py-3 text-sm font-extrabold text-white disabled:opacity-40">Partager la note</button></div></div>}

      {modal === "schedule-post" && <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-3 backdrop-blur-md" onClick={()=>setModal("create")}><div onClick={(event)=>event.stopPropagation()} className="w-full max-w-[390px] rounded-[24px] border border-white/10 bg-[#171c26] p-5"><h3 className="font-black">Programmer la publication</h3><p className="mt-1 text-xs text-[#9daabc]">Choisis une date future. La programmation sera simulée sur cet appareil.</p><input type="datetime-local" value={draftScheduleAt} onChange={(event)=>setDraftScheduleAt(event.target.value)} className="mt-4 w-full rounded-xl bg-[#222934] p-3 text-xs"/><button onClick={schedulePost} className="mt-3 w-full rounded-full bg-[#a78bfa] py-3 text-xs font-extrabold text-white">Confirmer la programmation</button></div></div>}
      {modal === "group-create" && <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-3 backdrop-blur-md" onClick={()=>setModal("")}><section onClick={(event)=>event.stopPropagation()} className="w-full max-w-[460px] overflow-hidden rounded-[25px] border border-white/10 bg-[#171c26] shadow-2xl"><header className="flex items-center justify-between border-b border-[#303743] px-5 py-4"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[#a78bfa]">MESSAGES · NOUVEAU GROUPE</p><h3 className="mt-1 text-base font-black">Créer un groupe</h3></div><button onClick={()=>setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#222934] text-[#b8c1cf]"><Icon name="close"/></button></header><div className="max-h-[72vh] space-y-4 overflow-y-auto p-5"><div className="flex items-center gap-3 rounded-2xl bg-[#202631] p-3"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#34294d] text-[#cbbaff]"><Icon name="users" size={23}/></span><div className="min-w-0 flex-1"><b className="block text-xs">Ton espace privé</b><p className="mt-1 text-[10px] leading-4 text-[#8f9bad]">Choisis quelques personnes, puis donne un nom au groupe.</p></div></div><label className="block text-[10px] font-bold text-[#c2c9d5]">Nom du groupe<input value={groupDraft.name} onChange={(event)=>setGroupDraft((current)=>({...current,name:event.target.value}))} maxLength={40} placeholder="Ex. Les proches, Projet créatif…" className="mt-1.5 w-full rounded-xl border border-[#343b48] bg-[#202631] p-3 text-xs outline-none focus:border-[#a78bfa]"/></label><label className="block text-[10px] font-bold text-[#c2c9d5]">Description (facultatif)<textarea value={groupDraft.description} onChange={(event)=>setGroupDraft((current)=>({...current,description:event.target.value}))} maxLength={140} placeholder="À quoi sert ce groupe ?" className="mt-1.5 min-h-16 w-full resize-none rounded-xl border border-[#343b48] bg-[#202631] p-3 text-xs outline-none focus:border-[#a78bfa]"/></label><div><div className="mb-2 flex items-center justify-between"><b className="text-[10px] font-bold text-[#c2c9d5]">Ajouter des participants</b><span className="rounded-full bg-[#2b2442] px-2.5 py-1 text-[9px] font-bold text-[#cbbaff]">{groupDraft.participantIds.length} sélectionné(s)</span></div><div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-[#303743] bg-[#141923] p-2">{chatContacts.filter((person)=>!person.group && person.userId && person.userId!==serverUserId).map((person)=><button key={person.userId} type="button" onClick={()=>toggleGroupParticipant(person.userId)} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${groupDraft.participantIds.includes(String(person.userId))?"bg-[#302747]":"hover:bg-[#202631]"}`}><Avatar person={person} size="h-9 w-9" online={person.online}/><span className="min-w-0 flex-1"><b className="block text-xs">{person.name}</b><small className="text-[9px] text-[#8f9bad]">{person.handle}</small></span><span className={`flex h-5 w-5 items-center justify-center rounded-full border ${groupDraft.participantIds.includes(String(person.userId))?"border-[#a78bfa] bg-[#a78bfa] text-white":"border-[#566174] text-transparent"}`}><Icon name="check" size={12}/></span></button>)}</div></div><label className="block text-[10px] font-bold text-[#c2c9d5]">Visibilité<select value={groupDraft.visibility} onChange={(event)=>setGroupDraft((current)=>({...current,visibility:event.target.value}))} className="mt-1.5 w-full rounded-xl border border-[#343b48] bg-[#202631] p-3 text-xs"><option>Privé</option><option>Sur invitation</option></select></label><button onClick={createChatGroup} disabled={groupSubmitting || !groupDraft.name.trim() || !groupDraft.participantIds.length} className="w-full rounded-full bg-[#a78bfa] py-3 text-xs font-extrabold text-white transition hover:bg-[#9271ee] disabled:cursor-not-allowed disabled:opacity-40">{groupSubmitting ? "Création en cours…" : `Créer le groupe · ${groupDraft.participantIds.length+1} membres`}</button><p className="text-center text-[9px] leading-4 text-[#78869a]">Les membres et les informations du groupe seront enregistrés sur le serveur et accessibles aux participants autorisés.</p></div></section></div>}
      {modal === "group-info" && groupInfoTarget && <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-3 backdrop-blur-md" onClick={()=>setModal("")}><section onClick={(event)=>event.stopPropagation()} className="w-full max-w-[420px] rounded-[25px] border border-white/10 bg-[#171c26] p-5 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[#a78bfa]">ESPACE DE GROUPE</p><h3 className="mt-1 text-xl font-black">{groupInfoTarget.name}</h3><p className="mt-1 text-[10px] text-[#9daabc]">{groupInfoTarget.members || groupInfoTarget.memberIds?.length || 1} membres · {groupInfoTarget.visibility || "Groupe privé"}</p></div><button onClick={()=>setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#222934]"><Icon name="close"/></button></div>{groupInfoTarget.description && <p className="mt-4 rounded-xl bg-[#202631] p-3 text-xs leading-5 text-[#bfc7d5]">{groupInfoTarget.description}</p>}<div className="mt-4 flex items-center justify-between"><b className="text-xs">Participants</b><span className="text-[9px] text-[#8f9bad]">Administrateur : {profile.name}</span></div><div className="mt-2 space-y-2">{(groupInfoTarget.memberProfiles || []).map((person)=>{const isCreator=String(person.id)===String(groupInfoTarget.createdBy);return <div key={person.id} className="flex items-center gap-2 rounded-xl bg-[#202631] p-2"><Avatar person={person} size="h-8 w-8"/><span className="min-w-0 flex-1 text-xs font-bold">{person.name}</span>{isCreator&&<span className="rounded-full bg-[#2b2442] px-2 py-1 text-[8px] font-bold text-[#cbbaff]">Admin</span>}</div>;})}</div><button onClick={()=>{setModal("");openGroupCreator();}} className="mt-4 w-full rounded-full border border-[#47405e] py-2.5 text-[10px] font-bold text-[#cbbaff]">Créer un autre groupe</button></section></div>}
      {modal === "community-create" && <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-3 backdrop-blur-md" onClick={()=>setModal("")}><div onClick={(event)=>event.stopPropagation()} className="w-full max-w-[430px] rounded-[24px] border border-white/10 bg-[#171c26] p-5"><div className="mb-4 flex items-center justify-between"><h3 className="font-black">Créer une communauté</h3><button onClick={()=>setModal("")}><Icon name="close"/></button></div><input value={communityDraft.name} onChange={(event)=>setCommunityDraft((current)=>({...current,name:event.target.value}))} placeholder="Nom de la communauté" className="mb-3 w-full rounded-xl bg-[#222934] p-3 text-xs"/><select value={communityDraft.topic} onChange={(event)=>setCommunityDraft((current)=>({...current,topic:event.target.value}))} className="mb-3 w-full rounded-xl bg-[#222934] p-3 text-xs">{categories.slice(1).map((item)=><option key={item}>{item}</option>)}</select><textarea value={communityDraft.description} onChange={(event)=>setCommunityDraft((current)=>({...current,description:event.target.value}))} placeholder="Description" className="mb-3 min-h-20 w-full rounded-xl bg-[#222934] p-3 text-xs"/><textarea value={communityDraft.rules} onChange={(event)=>setCommunityDraft((current)=>({...current,rules:event.target.value}))} placeholder="Règles" className="min-h-16 w-full rounded-xl bg-[#222934] p-3 text-xs"/><button onClick={createCommunity} className="mt-3 w-full rounded-full border border-[var(--adaptive-border)] py-3 text-xs font-extrabold">API serveur requise</button></div></div>}
      {modal === "community-detail" && activeCommunity && <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-3 backdrop-blur-md" onClick={()=>setModal("")}><div onClick={(event)=>event.stopPropagation()} className="max-h-[85vh] w-full max-w-[500px] overflow-y-auto rounded-[24px] border border-white/10 bg-[#171c26] p-5"><div className="flex items-start justify-between"><div><span className="text-[9px] font-black uppercase tracking-widest text-[#a78bfa]">COMMUNAUTÉ</span><h3 className="mt-1 text-xl font-black">{activeCommunity.name}</h3><p className="mt-1 text-xs text-[#9daabc]">{activeCommunity.members} membres · {activeCommunity.topic}</p></div><button onClick={()=>setModal("")}><Icon name="close"/></button></div><p className="mt-4 text-sm text-[#c5cbd7]">{activeCommunity.description}</p><div className="mt-3 rounded-xl bg-[#222934] p-3"><b className="text-xs">Règles</b><p className="mt-1 text-xs text-[#9daabc]">{activeCommunity.rules}</p></div><form className="mt-4" onSubmit={(event)=>{event.preventDefault();addCommunityPost(activeCommunity.id,event.currentTarget.elements.communityMessage.value);event.currentTarget.reset();}}><textarea name="communityMessage" placeholder="Partager avec cette communauté..." className="min-h-20 w-full rounded-xl bg-[#222934] p-3 text-xs"/><button className="mt-2 rounded-full bg-[#a78bfa] px-4 py-2 text-xs font-bold text-white">Publier</button></form><div className="mt-4 space-y-2">{communityPosts.filter((item)=>item.communityId===activeCommunity.id).map((item)=><div key={item.id} className="rounded-xl bg-[#222934] p-3"><b className="text-xs">{item.author}</b><p className="mt-1 text-xs text-[#c5cbd7]">{item.text}</p></div>)}</div></div></div>}
      {modal === "event-create" && <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-3 backdrop-blur-md" onClick={()=>setModal("")}><div onClick={(event)=>event.stopPropagation()} className="w-full max-w-[420px] rounded-[24px] border border-white/10 bg-[#171c26] p-5"><div className="mb-4 flex items-center justify-between"><h3 className="font-black">Créer un événement</h3><button onClick={()=>setModal("")}><Icon name="close"/></button></div><input value={eventDraft.title} onChange={(event)=>setEventDraft((current)=>({...current,title:event.target.value}))} placeholder="Titre" className="mb-3 w-full rounded-xl bg-[#222934] p-3 text-xs"/><input type="datetime-local" value={eventDraft.date} onChange={(event)=>setEventDraft((current)=>({...current,date:event.target.value}))} className="mb-3 w-full rounded-xl bg-[#222934] p-3 text-xs"/><input value={eventDraft.place} onChange={(event)=>setEventDraft((current)=>({...current,place:event.target.value}))} placeholder="Lieu / lien" className="mb-3 w-full rounded-xl bg-[#222934] p-3 text-xs"/><select value={eventDraft.community} onChange={(event)=>setEventDraft((current)=>({...current,community:event.target.value}))} className="w-full rounded-xl bg-[#222934] p-3 text-xs"><option value="">SOCIALITY</option>{communities.map((item)=><option key={item.id}>{item.name}</option>)}</select><button onClick={createEvent} className="mt-3 w-full rounded-full border border-[var(--adaptive-border)] py-3 text-xs font-extrabold">API serveur requise</button></div></div>}
      {modal === "new-message" && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#17151f]/45 p-3 backdrop-blur-sm" onClick={() => setModal("")}><div onClick={(event) => event.stopPropagation()} className="w-full max-w-[420px] rounded-[25px] bg-[#171c26] p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-black">Nouveau message</h2><p className="mt-1 text-xs text-[#9daabc]">Choisis une personne à contacter.</p></div><button onClick={() => setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#222934]"><Icon name="close" size={18}/></button></div>{chatContacts.map((person) => <button key={person.id} onClick={() => startConversation(person)} className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-[#29233f]"><Avatar person={person} size="h-10 w-10" online={person.online}/><span className="min-w-0 flex-1"><b className="block text-sm">{person.name}</b><small className="text-[10px] text-[#9daabc]">{person.handle}</small></span><Icon name="arrow" size={16} className="text-[#9ba8ba]"/></button>)}</div></div>}

      {modal === "account-view" && profileViewUser && <div className="sociality-account-view-overlay fixed inset-0 z-[86] flex items-center justify-center bg-black/75 p-2 backdrop-blur-md sm:p-4" onClick={()=>{profileViewRequestRef.current += 1; setProfileViewLoading(false); setModal("");}}><section onClick={(event)=>event.stopPropagation()} data-profile-layout={profileViewUser.profileCustomization?.layout || "classic"} data-profile-surface={profileViewUser.profileCustomization?.surface || "soft"} style={{"--profile-accent": profileViewUser.profileCustomization?.accent || "#8f8f8f", background: profileViewUser.profileCustomization?.surface === "graphite" ? "#1c2128" : profileViewUser.profileCustomization?.surface === "glass" ? "rgba(17,23,32,.88)" : "#111720"}} className="sociality-account-view-panel flex max-h-[94dvh] w-full max-w-[620px] flex-col overflow-hidden rounded-[26px] border border-white/10 text-white shadow-2xl"><header className="sociality-account-view-header flex items-center justify-between border-b border-white/10 px-4 py-3"><div><p className="text-[9px] font-black uppercase tracking-[.2em] text-[#a78bfa]">SOCIALITY · COMPTE</p><h2 className="sociality-account-view-title text-base font-black">Profil de {contactNicknames[profileViewUser.id] || profileViewUser.nickname || profileViewUser.name}</h2></div><button onClick={()=>setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icon name="close" size={18}/></button></header><div className="min-h-0 flex-1 overflow-y-auto"><div className="sociality-account-view-banner relative h-28 overflow-hidden bg-[radial-gradient(ellipse_at_20%_20%,rgba(167,139,250,.55),transparent_38%),linear-gradient(120deg,#171c26,#302744_55%,#111720)]">{(profileViewUser.bannerUrl || (profileViewUser.id==="me" && profileBanner)) && <img src={profileViewUser.bannerUrl || profileBanner} alt="Bannière" className="h-full w-full object-cover" style={{objectPosition:`${profileViewUser.profileCustomization?.bannerCrop?.x ?? 50}% ${profileViewUser.profileCustomization?.bannerCrop?.y ?? 50}%`,transform:`scale(${(profileViewUser.profileCustomization?.bannerCrop?.scale ?? 100)/100})`}}/>}<div className="absolute inset-0 bg-gradient-to-t from-[#111720] to-transparent"/></div><div className="sociality-account-view-body relative px-4 pb-4 sm:px-6"><div className="sociality-account-view-identity -mt-10 flex flex-wrap items-end gap-3"><span className="sociality-account-view-avatar rounded-full border-[4px] border-[#111720]"><Avatar person={profileViewUser} size="h-20 w-20" imageStyle={{objectPosition:`${profileViewUser.profileCustomization?.avatarCrop?.x ?? 50}% ${profileViewUser.profileCustomization?.avatarCrop?.y ?? 50}%`,transform:`scale(${(profileViewUser.profileCustomization?.avatarCrop?.scale ?? 100)/100})`}}/></span><div className="sociality-account-view-details min-w-0 flex-1 pb-1"><div className="flex flex-wrap items-center gap-2"><h3 className="sociality-account-view-name text-lg font-black">{contactNicknames[profileViewUser.id] || profileViewUser.nickname || profileViewUser.name}</h3><IdentityBadgeList identity={profileViewUser} compact/></div><div className="mt-1 flex flex-wrap items-center gap-2"><p className="text-[11px] text-[#9daabc]">{profileViewUser.handle || "Compte SOCIALITY"}</p><IdentityTypePill accountType={profileViewUser.accountType}/></div>{(contactNicknames[profileViewUser.id] || profileViewUser.nickname) && profileViewUser.id!=="me" && <p className="mt-0.5 text-[9px] text-[#7f8b9e]">Surnom personnel / nom affiché</p>}</div>{profileViewUser.id==="me" ? <button onClick={()=>{setModal("");goTo("Profil");}} className="rounded-full border border-white/15 bg-white/10 px-4 py-2 text-[10px] font-bold">Mon profil</button> : <div className="sociality-account-view-actions flex gap-2"><button onClick={()=>toggleAccountFollow(profileViewUser)} className={`rounded-full px-4 py-2 text-[10px] font-extrabold ${isFollowingAccount(profileViewUser)||isFollowRequestPending(profileViewUser)?"border border-white/15 bg-white/10 text-white":"bg-[#a78bfa] text-white"}`}>{isFollowRequestPending(profileViewUser)?"Demandée":isFollowingAccount(profileViewUser)?"Abonné":"Suivre"}</button><button onClick={()=>startConversation(profileViewUser)} className="rounded-full border border-white/15 bg-white/10 px-4 py-2 text-[10px] font-bold">Message</button></div>}</div>{profileViewUser.id!=="me" && profileViewUser.serverBacked && <div className="mt-3 flex justify-end"><button type="button" onClick={()=>void reportAccount(profileViewUser)} className="rounded-full border border-rose-300/20 px-3 py-2 text-[9px] font-bold text-rose-200/80">Signaler ce compte</button></div>}{profileViewUser.profileCustomization?.showBio !== false && <p className="mt-3 whitespace-pre-wrap text-xs leading-5 text-[#c1cad8]">{profileViewUser.bio || "Aucune biographie renseignée."}</p>}{Array.isArray(profileViewUser.profileLinks) && profileViewUser.profileLinks.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{profileViewUser.profileLinks.slice(0,5).map((item,index)=><a key={`${profileViewUser.id}-profile-link-${index}`} href={item.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-white/15 bg-white/[.06] px-3 py-2 text-[9px] font-bold text-white/85 hover:bg-white/[.12]">{item.label || "Lien"} ↗</a>)}</div>}{profileViewUser.id!=="me" && <label className="sociality-account-view-nickname mt-3 block text-[9px] font-bold text-[#8190a5]">Surnom privé (visible uniquement sur cet appareil)<input value={contactNicknames[profileViewUser.id] || ""} onChange={(event)=>setContactNicknames((current)=>({...current,[profileViewUser.id]:event.target.value.slice(0,32)}))} placeholder={`Ajouter un surnom pour ${profileViewUser.name}`} className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/[.05] px-3 py-2.5 text-xs text-white outline-none focus:border-[#a78bfa]"/></label>}{profileViewUser.profileCustomization?.showStats !== false && !profileViewUser.privateAccessRequired && <div className="sociality-account-view-stats mt-4 grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-white/[.035] p-3"><div className="text-center"><b className="text-base font-black">{(profileViewUser.postsCount ?? getAccountPosts(profileViewUser).length)}</b><p className="text-[9px] text-[#8b98ab]">Posts</p></div><button onClick={()=>{setProfileListTarget({person:profileViewUser,type:"followers"});setModal("profile-list");}} className="text-center"><b className="text-base font-black">{(profileViewUser.followersCount ?? getAccountFollowers(profileViewUser).length)}</b><p className="text-[9px] text-[#8b98ab]">Abonnés</p></button><button onClick={()=>{setProfileListTarget({person:profileViewUser,type:"following"});setModal("profile-list");}} className="text-center"><b className="text-base font-black">{(profileViewUser.followingCount ?? getAccountFollowing(profileViewUser).length)}</b><p className="text-[9px] text-[#8b98ab]">Abonnements</p></button><div className="text-center"><b className="text-base font-black">{getAccountLikes(profileViewUser)}</b><p className="text-[9px] text-[#8b98ab]">J'aime</p></div></div>}{profileViewHighlights.length>0&&<div className="mt-4"><h4 className="mb-2 text-xs font-black">Stories à la une</h4><div className="flex gap-3 overflow-x-auto pb-2">{profileViewHighlights.map((item)=><button key={item.id} onClick={()=>void openStory(item.story)} className="w-[68px] shrink-0 text-center">{item.story?.media?<img src={item.story.media} alt="" className="mx-auto h-14 w-14 rounded-full border-2 border-[#a78bfa] object-cover"/>:<span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#a78bfa] bg-[#2b2442] text-[#c9b7ff]">✦</span>}<span className="mt-1 block truncate text-[9px]">{item.title}</span></button>)}</div></div>}<div className="mt-5">{profileViewUser.privateAccessRequired ? <div className="rounded-2xl border border-[#a78bfa]/25 bg-[#a78bfa]/[.07] px-5 py-8 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#a78bfa]/15 text-[#d7c9ff]"><Icon name="lock" size={22}/></span><h4 className="mt-3 text-sm font-black">Ce compte est privé</h4><p className="mx-auto mt-2 max-w-sm text-[10px] leading-5 text-[#aeb8c8]">Envoie une demande d'abonnement. Les publications, les Réels et les médias de ce profil seront accessibles après acceptation.</p><button type="button" onClick={()=>toggleAccountFollow(profileViewUser)} className="mt-4 rounded-full bg-[#a78bfa] px-5 py-2.5 text-[10px] font-extrabold text-white">{isFollowRequestPending(profileViewUser)?"Annuler la demande":"Demander à suivre"}</button></div> : <><div className="mb-3 flex items-center justify-between"><h4 className="flex items-center gap-2 text-xs font-black"><Icon name="grid" size={15} className="text-[#cbbaff]"/> Publications</h4><span className="text-[9px] text-[#78869a]">{getAccountPosts(profileViewUser).length} contenu(s)</span></div>{getAccountPosts(profileViewUser).length ? <div className="grid grid-cols-3 gap-1.5">{getAccountPosts(profileViewUser).map((post)=><button key={post.id} onClick={()=>{setProfilePostDetail(post);setModal("profile-post");}} className="group relative aspect-square overflow-hidden rounded-xl bg-[#222934]">{post.image && post.mediaType!=="video" ? <img src={post.image} alt="Publication" className="h-full w-full object-cover transition group-hover:scale-105"/> : post.mediaType==="video" && post.image ? <video src={post.image} className="h-full w-full object-cover" muted playsInline/> : <div className="flex h-full items-center justify-center p-2 text-center text-[10px] text-[#d4d9e3]">{post.text || "Publication"}</div>}{post.mediaType==="video" && <span className="absolute right-2 top-2 text-white"><Icon name="play" size={14}/></span>}<span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/50 py-1.5 text-[9px] font-bold text-white"><Icon name="heart" size={12}/>{formatCount(post.likes||0)}</span></button>)}</div> : <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-xs text-[#8b98ab]">Aucune publication visible pour le moment.</div>}</>}</div><p className="mt-4 text-center text-[8px] leading-4 text-[#66758b]">{profileViewUser.serverBacked ? "Informations chargées depuis SOCIALITY." : "Aperçu local : les informations de ce profil ne sont pas encore reliées à un compte serveur."}</p></div></div></section></div>}

      {modal === "profile-list" && profileListTarget && <div className="sociality-profile-list-overlay fixed inset-0 z-[88] flex items-center justify-center bg-black/75 p-3 backdrop-blur-md" onClick={()=>setModal(profileViewUser?"account-view":"")}><section onClick={(event)=>event.stopPropagation()} className="sociality-profile-list-panel w-full max-w-[420px] overflow-hidden rounded-[24px] border border-white/10 bg-[#171c26] text-white shadow-2xl"><header className="flex items-center justify-between border-b border-white/10 px-4 py-3"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[#a78bfa]">{profileListTarget.type==="followers"?"RÉSEAU":"ABONNEMENTS"}</p><h3 className="mt-1 text-base font-black">{profileListTarget.type==="followers"?"Abonnés":"Abonnements"} · {profileListTarget.person.nickname || profileListTarget.person.name}</h3></div><button onClick={()=>setModal(profileViewUser?"account-view":"")} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icon name="close" size={17}/></button></header><div className="max-h-[65dvh] overflow-y-auto p-3">{(profileListTarget.type==="followers"?getAccountFollowers(profileListTarget.person):getAccountFollowing(profileListTarget.person)).length ? (profileListTarget.type==="followers"?getAccountFollowers(profileListTarget.person):getAccountFollowing(profileListTarget.person)).map((person)=><div key={person.id} className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-white/[.04]"><button onClick={()=>openAccount(person)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><Avatar person={person} size="h-10 w-10"/><span className="min-w-0"><b className="block truncate text-xs">{contactNicknames[person.id] || person.nickname || person.name}</b><small className="text-[9px] text-[#8f9bad]">{person.handle}</small></span></button>{person.id!=="me" && <button onClick={()=>toggleAccountFollow(person)} className={`rounded-full px-3 py-1.5 text-[9px] font-bold ${isFollowingAccount(person)?"bg-white/10 text-white":"bg-[#a78bfa] text-white"}`}>{isFollowingAccount(person)?"Abonné":"Suivre"}</button>}</div>) : <p className="py-10 text-center text-xs text-[#8c99ac]" role={followsLoadError ? "alert" : undefined}>{followsLoadError ? `Listes indisponibles : ${followsLoadError}` : "Aucun compte à afficher pour le moment."}</p>}</div></section></div>}

      {modal === "profile-post" && profilePostDetail && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3 backdrop-blur-md" onClick={()=>setModal(profileViewUser?"account-view":"")}><section onClick={(event)=>event.stopPropagation()} className="w-full max-w-[520px] overflow-hidden rounded-[24px] border border-white/10 bg-[#171c26] text-white shadow-2xl"><header className="flex items-center justify-between border-b border-white/10 px-4 py-3"><div className="flex items-center gap-2"><Avatar person={profilePostDetail.author} size="h-8 w-8"/><span><b className="block text-xs">{profilePostDetail.author?.name || "Membre"}</b><small className="text-[9px] text-[#8f9bad]">{profilePostDetail.time || "Publication"}</small></span></div><button onClick={()=>setModal(profileViewUser?"account-view":"")} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icon name="close" size={17}/></button></header>{profilePostDetail.image && (profilePostDetail.mediaType==="video"?<video src={profilePostDetail.image} controls playsInline className="max-h-[55dvh] w-full bg-black object-contain"/>:<img src={profilePostDetail.image} alt="Publication" className="max-h-[55dvh] w-full object-contain bg-black"/>)}<div className="p-4"><p className="whitespace-pre-wrap text-xs leading-5 text-[#d6dbe5]">{profilePostDetail.text}</p><div className="mt-3 flex flex-wrap items-center gap-4 border-t border-white/10 pt-3"><button onClick={()=>toggleLike(profilePostDetail)} className={`flex items-center gap-2 text-xs font-bold ${liked[profilePostDetail.id]?"text-[#f05b68]":"text-[#c3cad6]"}`}><Icon name="heart" size={18}/>{formatCount((profilePostDetail.likes||0))} J'aime</button><span className="text-[10px] text-[#8996a9]">{profilePostDetail.comments||0} commentaire(s)</span><span className="text-[10px] text-[#8996a9]">{profilePostDetail.category||"Social"}</span></div>{isOwnedServerPost(profilePostDetail) && <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">{(profilePostDetail.mediaItems || []).filter((media) => String(media.kind || "").toLowerCase() === "image" || String(media.mimeType || media.type || "").toLowerCase().startsWith("image/")).map((media,index)=><button key={`profile-edit-${media.id}`} type="button" onClick={()=>openPhotoEditor(profilePostDetail,media)} className="rounded-full border border-[#a78bfa]/30 bg-[#a78bfa]/10 px-3 py-2 text-[10px] font-bold text-[#d8cbff]">✦ Retoucher photo {index+1}</button>)}<button type="button" onClick={()=>void deletePost(profilePostDetail)} disabled={!!deletingPostIds[String(profilePostDetail.id).replace(/^post-/, "")]} className="rounded-full border border-rose-300/25 bg-rose-300/[.07] px-3 py-2 text-[10px] font-bold text-rose-200 disabled:opacity-40">{deletingPostIds[String(profilePostDetail.id).replace(/^post-/, "")]?"Suppression…":"Supprimer cette publication"}</button></div>}</div></section></div>}

      {modal === "profile-design" && <div className="fixed inset-0 z-[88] flex items-center justify-center bg-black/75 p-3 backdrop-blur-md" onClick={()=>setModal("")}><section onClick={(event)=>event.stopPropagation()} className="max-h-[92dvh] w-full max-w-[620px] overflow-y-auto rounded-[26px] border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 text-[var(--ui-text)] shadow-2xl sm:p-5"><header className="mb-4 flex items-start justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[var(--sociality-accent)]">PROFILE DESIGNER</p><h2 className="mt-1 text-lg font-black">Personnaliser mon profil</h2><p className="mt-1 text-[10px] leading-4 text-[var(--ui-muted)]">Prévisualise la présentation. Les styles sont publiés sur ton compte et restent disponibles après reconnexion.</p></div><button onClick={()=>setModal("")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--ui-border)] bg-[var(--ui-raised)]" aria-label="Fermer"><Icon name="close" size={17}/></button></header>
        <div className="mb-3 flex gap-2"><button onClick={()=>setProfilePreviewMode("mobile")} aria-pressed={profilePreviewMode==="mobile"} className={`rounded-full border px-3 py-2 text-[9px] font-bold ${profilePreviewMode==="mobile"?"border-[var(--sociality-accent)] bg-[var(--ui-raised)]":"border-[var(--ui-border)]"}`}>Aperçu mobile</button><button onClick={()=>setProfilePreviewMode("desktop")} aria-pressed={profilePreviewMode==="desktop"} className={`rounded-full border px-3 py-2 text-[9px] font-bold ${profilePreviewMode==="desktop"?"border-[var(--sociality-accent)] bg-[var(--ui-raised)]":"border-[var(--ui-border)]"}`}>Aperçu ordinateur</button></div>
        <div className={`profile-design-preview mx-auto mb-4 overflow-hidden rounded-[22px] border border-[var(--ui-border)] ${profilePreviewMode==="mobile"?"max-w-[360px]":"max-w-full"}`} data-profile-layout={profileAppearance.layout} data-profile-surface={profileAppearance.surface} style={{"--profile-accent":profileAppearance.accent}}><div className="relative h-24 overflow-hidden bg-[linear-gradient(120deg,#20242b,#59616d)]">{profileBanner && <img src={profileBanner} alt="Bannière" className="h-full w-full object-cover" style={{objectPosition:`${profileAppearance.bannerCrop?.x ?? 50}% ${profileAppearance.bannerCrop?.y ?? 50}%`,transform:`scale(${(profileAppearance.bannerCrop?.scale ?? 100)/100})`}}/>}<div className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent"/></div><div className="p-3"><div className="flex items-end gap-3"><Avatar person={profile} size="h-14 w-14" imageStyle={{objectPosition:`${profileAppearance.avatarCrop?.x ?? 50}% ${profileAppearance.avatarCrop?.y ?? 50}%`,transform:`scale(${(profileAppearance.avatarCrop?.scale ?? 100)/100})`}}/><div className="min-w-0 flex-1"><b className="block truncate text-sm">{profile.nickname||profile.name}</b><small className="text-[9px] opacity-70">{profile.handle}</small></div><span className="rounded-full px-3 py-1.5 text-[8px] font-bold" style={{background:`color-mix(in srgb,${profileAppearance.accent} 16%,transparent)`,color:profileAppearance.accent}}>SOCIALITY</span></div>{profileAppearance.showBio && <p className="mt-3 text-[10px] leading-4 opacity-80">{profile.bio||"Ta biographie apparaîtra ici."}</p>}{profileAppearance.showStats && <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--ui-border)] pt-3 text-center"><span><b className="block text-sm">{getAccountPosts(profile).length}</b><small className="text-[8px] opacity-60">Publications</small></span><span><b className="block text-sm">{getAccountFollowers(profile).length}</b><small className="text-[8px] opacity-60">Abonnés</small></span><span><b className="block text-sm">{getAccountFollowing(profile).length}</b><small className="text-[8px] opacity-60">Abonnements</small></span></div>}</div></div>
        <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-2xl border border-[var(--ui-border)] p-3"><b className="text-[11px]">Disposition</b><div className="mt-2 grid grid-cols-3 gap-1.5">{[{id:"classic",label:"Classique"},{id:"spotlight",label:"Mise en avant"},{id:"minimal",label:"Minimal"}].map(item=><button key={item.id} onClick={()=>setProfileAppearance(current=>({...current,layout:item.id}))} aria-pressed={profileAppearance.layout===item.id} className={`rounded-xl border px-2 py-2.5 text-[9px] font-bold ${profileAppearance.layout===item.id?"border-[var(--profile-accent)] bg-[var(--ui-raised)]":"border-[var(--ui-border)]"}`}>{item.label}</button>)}</div></div>
          <div className="rounded-2xl border border-[var(--ui-border)] p-3"><b className="text-[11px]">Style des surfaces</b><div className="mt-2 grid grid-cols-3 gap-1.5">{[{id:"soft",label:"Soft"},{id:"glass",label:"Glass"},{id:"graphite",label:"Graphite"}].map(item=><button key={item.id} onClick={()=>setProfileAppearance(current=>({...current,surface:item.id}))} aria-pressed={profileAppearance.surface===item.id} className={`rounded-xl border px-2 py-2.5 text-[9px] font-bold ${profileAppearance.surface===item.id?"border-[var(--profile-accent)] bg-[var(--ui-raised)]":"border-[var(--ui-border)]"}`}>{item.label}</button>)}</div></div></div>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] p-3 text-[10px] font-bold">Accent du profil<input type="color" value={profileAppearance.accent} onChange={(event)=>setProfileAppearance(current=>({...current,accent:event.target.value}))} className="h-9 w-12 cursor-pointer rounded-lg border border-[var(--ui-border)] bg-transparent p-1"/></label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <section className="rounded-xl border border-[var(--ui-border)] p-3"><b className="text-[10px]">Recadrage de la bannière</b>{[{key:"x",label:"Horizontal",min:0,max:100},{key:"y",label:"Vertical",min:0,max:100},{key:"scale",label:"Zoom",min:100,max:160}].map((item)=><label key={`banner-crop-${item.key}`} className="mt-2 block text-[9px] text-[var(--ui-muted)]">{item.label} · {profileAppearance.bannerCrop?.[item.key] ?? (item.key==="scale"?100:50)}{item.key==="scale"?"%":"%"}<input type="range" min={item.min} max={item.max} value={profileAppearance.bannerCrop?.[item.key] ?? (item.key==="scale"?100:50)} onChange={(event)=>setProfileAppearance(current=>({...current,bannerCrop:{...(current.bannerCrop||{x:50,y:50,scale:100}),[item.key]:Number(event.target.value)}}))} className="mt-1 w-full"/></label>)}</section>
          <section className="rounded-xl border border-[var(--ui-border)] p-3"><b className="text-[10px]">Recadrage de la photo</b>{[{key:"x",label:"Horizontal",min:0,max:100},{key:"y",label:"Vertical",min:0,max:100},{key:"scale",label:"Zoom",min:100,max:160}].map((item)=><label key={`avatar-crop-${item.key}`} className="mt-2 block text-[9px] text-[var(--ui-muted)]">{item.label} · {profileAppearance.avatarCrop?.[item.key] ?? (item.key==="scale"?100:50)}{item.key==="scale"?"%":"%"}<input type="range" min={item.min} max={item.max} value={profileAppearance.avatarCrop?.[item.key] ?? (item.key==="scale"?100:50)} onChange={(event)=>setProfileAppearance(current=>({...current,avatarCrop:{...(current.avatarCrop||{x:50,y:50,scale:100}),[item.key]:Number(event.target.value)}}))} className="mt-1 w-full"/></label>)}</section>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2"><label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] p-3 text-[10px] font-bold">Afficher la biographie<input type="checkbox" checked={profileAppearance.showBio} onChange={(event)=>setProfileAppearance(current=>({...current,showBio:event.target.checked}))}/></label><label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] p-3 text-[10px] font-bold">Afficher les statistiques<input type="checkbox" checked={profileAppearance.showStats} onChange={(event)=>setProfileAppearance(current=>({...current,showStats:event.target.checked}))}/></label></div>
        <div className="mt-4 flex flex-wrap justify-between gap-2"><button onClick={()=>setProfileAppearance(DEFAULT_PROFILE_APPEARANCE)} className="rounded-full border border-[var(--ui-border)] px-4 py-2.5 text-[10px] font-bold">Réinitialiser</button><button onClick={saveProfileAppearance} className="rounded-full bg-[var(--ui-text)] px-5 py-2.5 text-[10px] font-extrabold text-[var(--ui-page)]">Publier les modifications</button></div>
      </section></div>}

      {modal === "profile" && <div className="fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-md" onClick={() => setModal("")}>
        <section role="dialog" aria-modal="true" aria-labelledby="sociality-profile-dialog-title" onClick={(event) => event.stopPropagation()} className="my-auto max-h-[92dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-[26px] border border-white/12 bg-[#11151d] p-5 text-white shadow-[0_28px_100px_rgba(0,0,0,.65)] sm:p-6">
          <header className="sticky top-0 z-10 -mx-5 -mt-5 mb-5 flex items-center justify-between border-b border-white/10 bg-[#11151d]/95 px-5 py-4 backdrop-blur-xl sm:-mx-6 sm:-mt-6 sm:px-6">
            <div><p className="text-[9px] font-black uppercase tracking-[.18em] text-white/45">SOCIALITY · PROFIL</p><h2 id="sociality-profile-dialog-title" className="mt-1 text-base font-black">Modifier ton profil</h2></div>
            <button type="button" onClick={() => setModal("")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[.08] text-white/80 hover:bg-white/[.14]" aria-label="Fermer la modification du profil"><Icon name="close" size={18}/></button>
          </header>
          <label className="mb-4 block text-xs font-bold text-white/75">Nom<input value={profileDraft.name} onChange={(event) => setProfileDraft((current) => ({ ...current, name: event.target.value }))} className="mt-2 w-full rounded-xl border border-white/12 bg-[#1b222d] px-3.5 py-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/35 focus:ring-2 focus:ring-white/10"/></label>
          <label className="mb-4 block text-xs font-bold text-white/75">Identifiant<input value={profileDraft.handle} onChange={(event) => setProfileDraft((current) => ({ ...current, handle: event.target.value.startsWith("@") ? event.target.value : `@${event.target.value}` }))} className="mt-2 w-full rounded-xl border border-white/12 bg-[#1b222d] px-3.5 py-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/35 focus:ring-2 focus:ring-white/10"/></label>
          <label className="mb-4 block text-xs font-bold text-white/75">Surnom public <span className="font-normal text-white/40">(facultatif)</span><input value={profileDraft.nickname || ""} maxLength={32} onChange={(event) => setProfileDraft((current) => ({ ...current, nickname: event.target.value }))} placeholder="Comment veux-tu être appelé ?" className="mt-2 w-full rounded-xl border border-white/12 bg-[#1b222d] px-3.5 py-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/35 focus:ring-2 focus:ring-white/10"/></label>
          <label className="mb-4 block text-xs font-bold text-white/75">Type de compte<select value={profileDraft.accountType || "personal"} onChange={(event) => setProfileDraft((current) => ({ ...current, accountType: event.target.value }))} className="mt-2 w-full rounded-xl border border-white/12 bg-[#1b222d] px-3.5 py-3 text-sm text-white outline-none focus:border-white/35 focus:ring-2 focus:ring-white/10">{ACCOUNT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select><small className="mt-1.5 block text-[10px] font-normal leading-4 text-white/45">Le type de compte décrit ton activité. Les paramètres de confidentialité restent indépendants.</small></label>
          <label className="mb-4 block text-xs font-bold text-white/75">Bio<textarea value={profileDraft.bio} onChange={(event) => setProfileDraft((current) => ({ ...current, bio: event.target.value }))} className="mt-2 min-h-28 w-full resize-y rounded-xl border border-white/12 bg-[#1b222d] px-3.5 py-3 text-sm leading-5 text-white outline-none placeholder:text-white/35 focus:border-white/35 focus:ring-2 focus:ring-white/10"/></label>
          <label className="mb-5 block text-xs font-bold text-white/75">Liens externes · 5 maximum<textarea value={profileDraft.links || ""} onChange={(event) => setProfileDraft((current) => ({ ...current, links: event.target.value }))} placeholder={'https://monsite.fr\nhttps://instagram.com/monprofil'} className="mt-2 min-h-28 w-full resize-y rounded-xl border border-white/12 bg-[#1b222d] px-3.5 py-3 text-sm leading-6 text-white outline-none placeholder:text-white/35 focus:border-white/35 focus:ring-2 focus:ring-white/10"/><small className="mt-1.5 block text-[10px] font-normal leading-4 text-white/45">Un lien HTTPS par ligne. Les anciens séparateurs « \n » sont automatiquement reconvertis en retours à la ligne.</small></label>
          <label className="mb-5 flex items-start gap-3 rounded-xl border border-white/10 bg-white/[.04] p-3 text-xs"><input type="checkbox" checked={profileDraft.isPrivate === true} onChange={(event) => setProfileDraft((current) => ({ ...current, isPrivate: event.target.checked }))} className="mt-0.5 h-4 w-4 accent-violet-400"/><span><b className="block text-white">Profil privé</b><small className="mt-1 block leading-4 text-white/50">Les abonnements deviennent des demandes à accepter. Tes publications et médias restent protégés côté serveur.</small></span></label>
          <button type="button" onClick={saveProfile} disabled={!profileDraft.name.trim() || !profileDraft.handle.trim()} className="w-full rounded-full bg-white py-3.5 text-sm font-extrabold text-[#11151d] shadow-lg transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40">Enregistrer le profil</button>
        </section>
      </div>}
      {modal === "message-requests" && <div className="fixed inset-0 z-[92] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm" onClick={() => setModal("")}><section onClick={(event) => event.stopPropagation()} className="flex max-h-[82dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-[24px] border border-white/10 bg-[#171c26] text-white shadow-2xl"><header className="flex items-center justify-between border-b border-white/10 px-5 py-4"><div><p className="text-[9px] font-black uppercase tracking-[.18em] text-[#a78bfa]">MESSAGERIE</p><h3 className="mt-1 text-lg font-black">Demandes de messages</h3><p className="mt-1 text-[10px] text-white/50">Les demandes initiales sont limitées à trois messages.</p></div><button onClick={() => setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icon name="close" size={17}/></button></header><div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">{messageRequestsLoading ? <p className="py-10 text-center text-xs text-white/50">Chargement des demandes…</p> : messageRequests.length ? messageRequests.map((item) => <article key={item.id} className="rounded-2xl border border-white/[.08] bg-white/[.035] p-3"><div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-xs font-extrabold">{item.participant?.displayName || item.participant?.username || "Compte SOCIALITY"}</p><p className="mt-0.5 text-[9px] text-white/45">{item.direction === "incoming" ? "Demande reçue" : "Demande envoyée"} · {item.status}</p></div><span className="shrink-0 rounded-full bg-white/[.07] px-2 py-1 text-[9px] text-white/55">{item.status === "pending" ? `${item.messageCount}/3 messages` : `${item.messageCount} messages`}</span></div><p className="mt-2 line-clamp-2 text-[11px] leading-5 text-white/70">{item.lastMessage || "Aucun message."}</p>{item.status === "pending" && item.direction === "incoming" && <div className="mt-3 flex flex-wrap gap-2"><button onClick={() => void handleMessageRequestAction(item,"accept")} className="rounded-full bg-[#a78bfa] px-3 py-2 text-[10px] font-extrabold text-white">Accepter</button><button onClick={() => void handleMessageRequestAction(item,"refuse")} className="rounded-full bg-white/10 px-3 py-2 text-[10px] font-bold text-white/75">Refuser</button><button onClick={() => void handleMessageRequestAction(item,"ignore")} className="rounded-full bg-white/10 px-3 py-2 text-[10px] font-bold text-white/75">Ignorer</button><button onClick={() => void handleMessageRequestAction(item,"block")} className="rounded-full bg-[#4a2028] px-3 py-2 text-[10px] font-bold text-[#ffc1c8]">Bloquer</button><button onClick={() => void handleMessageRequestAction(item,"report")} className="rounded-full border border-white/10 px-3 py-2 text-[10px] font-bold text-white/55">Signaler</button></div>}</article>) : <p className="py-10 text-center text-xs text-white/50">Aucune demande de message pour le moment.</p>}</div></section></div>}

      {modal === "reel-comments" && activeReel && <div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setModal("")}><section onClick={(event) => event.stopPropagation()} className="flex max-h-[78dvh] w-full max-w-[560px] flex-col rounded-t-[26px] border border-white/10 bg-[#171923] p-4 text-white shadow-2xl sm:rounded-[26px]"><div className="mb-3 flex items-center justify-between"><div><p className="text-[9px] font-extrabold uppercase tracking-[.18em] text-white/45">Conversation sur le Réel</p><h3 className="mt-1 text-base font-black">Commentaires</h3></div><button onClick={() => setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Icon name="close" size={17}/></button></div><p className="mb-3 line-clamp-1 text-xs text-white/60">{activeReel.title} · {activeReel.author?.name}</p><div className="min-h-0 flex-1 space-y-3 overflow-y-auto rounded-2xl bg-white/[.04] p-3">{reelCommentsLoading[activeReel.id] ? <p className="py-8 text-center text-xs text-white/55">Chargement des commentaires…</p> : (reelComments[activeReel.id] || []).length ? reelComments[activeReel.id].map((comment) => <div key={comment.id} className="space-y-2"><div className="flex items-start gap-2.5"><Avatar person={{name:comment.author,avatar:comment.avatar,handle:comment.username ? `@${comment.username}` : ""}} size="h-8 w-8"/><div className="min-w-0 flex-1"><p className="rounded-2xl bg-white/[.07] px-3 py-2 text-xs leading-5"><b className="mr-1 text-white">{comment.author}</b>{comment.text}</p><button type="button" onClick={() => { setReelReplyTo(comment.id); setReelCommentDraft(""); }} className="ml-3 mt-1 text-[10px] font-bold text-white/55 hover:text-white">Répondre</button></div></div>{(comment.replies || []).map((reply) => <div key={reply.id} className="ml-9 flex items-start gap-2"><Avatar person={{name:reply.author,avatar:reply.avatar,handle:reply.username ? `@${reply.username}` : ""}} size="h-7 w-7"/><p className="min-w-0 flex-1 rounded-2xl bg-white/[.045] px-3 py-2 text-[11px] leading-5"><b className="mr-1 text-white">{reply.author}</b>{reply.text}</p></div>)}</div>) : <p className="py-8 text-center text-xs text-white/45">Sois le premier à commenter ce Réel.</p>}</div><form onSubmit={publishReelComment} className="mt-3 flex items-center gap-2"><div className="min-w-0 flex-1">{reelReplyTo && <button type="button" onClick={() => setReelReplyTo(null)} className="mb-1 block text-[9px] font-bold text-white/55">Réponse en cours · Annuler</button>}<input value={reelCommentDraft} onChange={(event) => setReelCommentDraft(event.target.value)} maxLength={2000} placeholder={reelReplyTo ? "Écrire une réponse..." : "Ajouter un commentaire..."} className="w-full rounded-full border border-white/10 bg-white/[.07] px-4 py-3 text-xs text-white outline-none placeholder:text-white/40"/></div><button disabled={!reelCommentDraft.trim()} className="rounded-full bg-[#a78bfa] px-4 py-3 text-xs font-extrabold text-white disabled:opacity-40">Envoyer</button></form></section></div>}

      {modal === "reel" && activeReel && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm" onClick={() => setModal("")}><div onClick={(event) => event.stopPropagation()} className="relative flex aspect-[9/16] max-h-[88vh] w-full max-w-[390px] flex-col justify-between overflow-hidden rounded-[28px] bg-[#17151f] text-white shadow-2xl">{activeReel.mediaType === "video" ? <video src={activeReel.image} autoPlay muted loop controls playsInline className="absolute inset-0 h-full w-full bg-black object-contain"/> : <img src={activeReel.image} alt="Aperçu du réel" className="absolute inset-0 h-full w-full object-cover opacity-80"/>}<div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/75"/><div className="relative flex items-center justify-between p-4"><span className="rounded-full bg-black/25 px-3 py-1.5 text-[10px] font-bold backdrop-blur">Réels · Pour toi</span><button onClick={() => setModal("")} className="flex h-9 w-9 items-center justify-center rounded-full bg-black/30"><Icon name="close" size={19}/></button></div><div className="relative flex flex-1 items-center justify-center"><span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/40 bg-[#171c26]/15 backdrop-blur"><Icon name="play" size={29}/></span></div><div className="relative flex items-end justify-between gap-4 p-5"><div><p className="text-base font-black">{activeReel.title}</p><p className="mt-1 text-xs text-white/80">{activeReel.author.handle} · {activeReel.category}</p><p className="mt-2 max-w-[250px] text-[10px] leading-4 text-white/75">Contenu publié sur SOCIALITY.</p></div><div className="flex flex-col items-center gap-4"><button onClick={() => void toggleReelLike(activeReel)} className={`flex flex-col items-center gap-1 ${(reelLikes[activeReel.id] ?? activeReel.likedByMe) ? "text-[#f05b68]" : ""}`}><Icon name="heart" size={24}/><small className="text-[9px]">{(reelLikes[activeReel.id] ?? activeReel.likedByMe) ? "Aimé" : "J'aime"}</small></button><button onClick={() => { setModal("reel-comments"); void loadReelComments(activeReel); }} className="flex flex-col items-center gap-1"><Icon name="comment" size={23}/><small className="text-[9px]">{(reelComments[activeReel.id]||[]).length} Comm.</small></button><button onClick={() => { setModal(""); void shareReel(activeReel); }} className="flex flex-col items-center gap-1"><Icon name="share" size={20}/><small className="text-[9px]">Partager</small></button></div></div></div></div>}

      {photoEditorTarget && <PhotoEditor post={photoEditorTarget.post} media={photoEditorTarget.media} onClose={() => setPhotoEditorTarget(null)} onSave={saveRetouchedPhoto} />}

      {callPreview && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/85 p-4 backdrop-blur-lg"><div className="w-full max-w-[390px] rounded-[28px] border border-white/10 bg-[#171c26] p-6 text-center shadow-2xl"><span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#2b2442] text-2xl text-[#c9b7ff]"><Icon name={callPreview.kind === "audio" ? "phone" : "videoCamera"} size={28}/></span><h3 className="mt-4 text-xl font-black">Aperçu d'appel {callPreview.kind}</h3><p className="mt-2 text-sm text-[#a3afc0]">Avec {callPreview.contact}</p><p className="mt-4 rounded-xl bg-[#222934] p-3 text-[11px] leading-5 text-[#9daabc]">L'interface d'appel est prête pour la bêta locale. Les appels réels nécessitent une signalisation temps réel, un serveur et l'autorisation des appareils.</p><button onClick={()=>setCallPreview(null)} className="mt-4 w-full rounded-full bg-[#a78bfa] py-3 text-xs font-extrabold text-white">Fermer l'aperçu</button></div></div>}

      <style jsx global>{`
        /* V24 final layer: this intentionally follows all historical embedded styles. */
        .sociality-shell[data-sociality-v24="true"] { --led-color:#bdbdbd !important; --sociality-accent:#bdbdbd !important; --ui-accent:#bdbdbd !important; }
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="dark"] { color:#fafafa !important; background-color:#080808 !important; }
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="light"] { color:#111111 !important; background-color:#fafafa !important; }

        /* Neutralize legacy purple, pink, blue and green accents without removing controls. */
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"]) :is(
          [class*="text-[#a78bfa]"],[class*="text-[#cbbaff]"],[class*="text-[#d2c5ff]"],[class*="text-[#d1c4ff]"],
          [class*="text-[#c9b7ff]"],[class*="text-[#e3d8ff]"],[class*="text-[#66c7ee]"],[class*="text-[#7eaaff]"],
          [class*="text-[#82c99a]"],[class*="text-[#f0b6c4]"],[class*="text-[#e2b6c4]"],[class*="text-[#ff9ab1]"],
          [class*="text-[#ff809f]"],[class*="text-[#f05b68]"],[class*="text-[#b04760]"],[class*="text-rose-"]
        ) { color:var(--adaptive-ink,#fafafa) !important; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"]) :is(
          [class*="border-[#a78bfa]"],[class*="border-[#51456f]"],[class*="border-[#62547e]"],[class*="border-rose-"]
        ) { border-color:var(--adaptive-border,rgba(128,128,128,.24)) !important; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"]) :is(
          [class*="bg-[#a78bfa]"],[class*="bg-[#9878ff]"],[class*="bg-[#9275e9]"],[class*="bg-[#44365f]"],
          [class*="bg-[#2b2442]"],[class*="bg-[#302544]"],[class*="bg-[#3a2632]"],[class*="bg-[#653b34]"],
          [class*="bg-rose-"]
        ) { background:#262626 !important; background-image:none !important; color:#fafafa !important; border-color:rgba(128,128,128,.32) !important; box-shadow:none !important; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="light"] :is(
          [class*="bg-[#a78bfa]"],[class*="bg-[#9878ff]"],[class*="bg-[#9275e9]"],[class*="bg-[#44365f]"],
          [class*="bg-[#2b2442]"],[class*="bg-[#302544]"],[class*="bg-[#3a2632]"],[class*="bg-[#653b34]"],
          [class*="bg-rose-"]
        ) { background:#111111 !important; color:#ffffff !important; }

        /* Consistent dark surfaces and text. */
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="dark"] :is(header,main,aside,nav) { color:#fafafa; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="dark"] main :is(section,article,aside > section),
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="dark"] [role="dialog"] { border-color:rgba(255,255,255,.12) !important; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="dark"] main :is(
          [class*="bg-[#171c26]"],[class*="bg-[#171923]"],[class*="bg-[#10151e]"],[class*="bg-[#111720]"],
          [class*="bg-[#202631]"],[class*="bg-[#1c222d]"],[class*="bg-[#242936]"],[class*="bg-[#222934]"],
          [class*="bg-[#191e28]"],[class*="bg-[#1a1f29]"],[class*="bg-[#131923]"],[class*="bg-[#141923]"]
        ) { background:#111111 !important; background-image:none !important; color:#fafafa !important; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="dark"] main :is(
          [class*="text-[#f0f2f7]"],[class*="text-[#e8ecf4]"],[class*="text-[#e7eaf2]"],[class*="text-[#c5cbd7]"],
          [class*="text-[#c1cad8]"],[class*="text-[#d4d9e3]"]
        ) { color:#f5f5f5 !important; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="dark"] main :is(
          [class*="text-[#9daabc]"],[class*="text-[#9ba8ba]"],[class*="text-[#a1adbf]"],[class*="text-[#91a0b3]"],
          [class*="text-[#8f9bad]"],[class*="text-[#8794a8]"],[class*="text-[#8290a4]"]
        ) { color:#a3a3a3 !important; }

        /* True white light mode. Keep photographs and video overlays untouched. */
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="light"] main :is(section,article,aside > section),
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="light"] [role="dialog"] {
          background-color:#ffffff !important; color:#111111 !important; border-color:rgba(0,0,0,.12) !important;
          box-shadow:0 12px 34px rgba(0,0,0,.055) !important;
        }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="light"] main :is(
          [class*="bg-[#171c26]"],[class*="bg-[#171923]"],[class*="bg-[#10151e]"],[class*="bg-[#111720]"],
          [class*="bg-[#202631]"],[class*="bg-[#1c222d]"],[class*="bg-[#242936]"],[class*="bg-[#222934]"],
          [class*="bg-[#191e28]"],[class*="bg-[#1a1f29]"],[class*="bg-[#131923]"],[class*="bg-[#141923]"]
        ) { background:#ffffff !important; background-image:none !important; color:#111111 !important; border-color:rgba(0,0,0,.12) !important; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="light"] main :is(
          [class*="text-[#f0f2f7]"],[class*="text-[#e8ecf4]"],[class*="text-[#e7eaf2]"],[class*="text-[#c5cbd7]"],
          [class*="text-[#c1cad8]"],[class*="text-[#d4d9e3]"]
        ) { color:#111111 !important; }
        .sociality-shell[data-sociality-v24="true"]:not([data-page="Réels"])[data-visual-tone="light"] main :is(
          [class*="text-[#9daabc]"],[class*="text-[#9ba8ba]"],[class*="text-[#a1adbf]"],[class*="text-[#91a0b3]"],
          [class*="text-[#8f9bad]"],[class*="text-[#8794a8]"],[class*="text-[#8290a4]"]
        ) { color:#666666 !important; }
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="light"] main :is(input,textarea,select) { background:#f7f7f7 !important; color:#111111 !important; border-color:rgba(0,0,0,.16) !important; }

        /* Monochrome translucent header and navigation. */
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="dark"] > header {
          background:rgba(8,8,8,.76) !important; border-color:rgba(255,255,255,.10) !important;
          box-shadow:0 8px 26px rgba(0,0,0,.16) !important; backdrop-filter:blur(26px) saturate(135%) !important;
        }
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="light"] > header {
          background:rgba(250,250,250,.82) !important; border-color:rgba(0,0,0,.10) !important;
          box-shadow:0 8px 26px rgba(0,0,0,.055) !important; backdrop-filter:blur(26px) saturate(135%) !important;
        }
        .sociality-shell[data-sociality-v24="true"] .sociality-dock.sociality-dock-v17 {
          background:rgba(18,18,18,var(--nav-glass-opacity,.72)) !important; background-image:none !important;
          color:#fafafa !important; border:1px solid rgba(255,255,255,.20) !important;
          -webkit-backdrop-filter:blur(var(--nav-glass-blur,28px)) saturate(145%) !important;
          backdrop-filter:blur(var(--nav-glass-blur,28px)) saturate(145%) !important;
          box-shadow:0 16px 48px rgba(0,0,0,.26),inset 0 1px 0 rgba(255,255,255,.15) !important;
        }
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="light"] .sociality-dock.sociality-dock-v17 {
          background:rgba(250,250,250,var(--nav-glass-opacity,.78)) !important; color:#111111 !important;
          border-color:rgba(0,0,0,.14) !important; box-shadow:0 16px 42px rgba(0,0,0,.11),inset 0 1px 0 rgba(255,255,255,.9) !important;
        }
        .sociality-shell[data-sociality-v24="true"] .sociality-dock-v17 button:not(.sociality-create-button) { color:#bdbdbd !important; background:transparent !important; }
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="light"] .sociality-dock-v17 button:not(.sociality-create-button) { color:#555555 !important; }
        .sociality-shell[data-sociality-v24="true"] .sociality-dock-v17 button[aria-current="page"] { background:rgba(255,255,255,.12) !important; color:#ffffff !important; }
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="light"] .sociality-dock-v17 button[aria-current="page"] { background:rgba(0,0,0,.07) !important; color:#111111 !important; }
        .sociality-shell[data-sociality-v24="true"] .sociality-dock-v17 .sociality-create-button {
          background:linear-gradient(145deg,#eeeeee,#777777 55%,#222222) !important; color:#080808 !important;
          border:1px solid rgba(255,255,255,.85) !important; box-shadow:0 8px 24px rgba(0,0,0,.30),inset 0 1px 0 rgba(255,255,255,.65) !important;
        }
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="light"] .sociality-dock-v17 .sociality-create-button {
          background:linear-gradient(145deg,#ffffff,#cfcfcf) !important; color:#080808 !important; border-color:rgba(0,0,0,.22) !important;
        }
        .sociality-shell[data-sociality-v24="true"] .sociality-create-button::before,
        .sociality-shell[data-sociality-v24="true"] .sociality-create-button::after { border-color:rgba(128,128,128,.28) !important; box-shadow:none !important; }
        .sociality-shell[data-sociality-v24="true"] .sociality-create-button svg { stroke:#111111 !important; }

        /* Legacy crown/City Night selections resolve to the new Fond 2 identity. */
        .sociality-shell[data-sociality-v24="true"][data-visual-tone="dark"] { background-color:#080808 !important; }
        .sociality-shell[data-sociality-v24="true"] :is(button,a) { transition:background-color .18s ease,border-color .18s ease,color .18s ease,box-shadow .18s ease,transform .18s ease; }
        .sociality-shell[data-sociality-v24="true"] button:active { transform:scale(.985); }
        .sociality-shell[data-sociality-v24="true"] svg { shape-rendering:geometricPrecision; stroke-width:1.8; }
        .sociality-shell[data-sociality-v24="true"] ::selection { background:#bdbdbd; color:#080808; }
        .sociality-shell[data-sociality-v24="true"] .sociality-algo-float { filter:grayscale(1); }
        .sociality-shell[data-sociality-v24="true"] .algo-face { filter:grayscale(1); }
        .sociality-shell[data-sociality-v24="true"] [class*="from-[#a78bfa]"],
        .sociality-shell[data-sociality-v24="true"] [class*="to-[#8464e8]"],
        .sociality-shell[data-sociality-v24="true"] [class*="from-[#302544]"],
        .sociality-shell[data-sociality-v24="true"] [class*="to-[#171c26]"] { --tw-gradient-from:#777777 !important; --tw-gradient-to:#181818 !important; --tw-gradient-stops:#777777,#181818 !important; }
        .sociality-shell[data-sociality-v24="true"] .sociality-dock-v17 button[aria-current="page"]::after { background:currentColor !important; box-shadow:none !important; }
        .sociality-shell[data-sociality-v24="true"][data-page="Réels"] { background:#000 !important; color:#fff !important; }
        .sociality-shell[data-sociality-v24="true"][data-page="Réels"] .sociality-algo-float { display:none !important; }
        @media(max-width:767px) {
          .sociality-shell[data-sociality-v24="true"] { padding-bottom:calc(98px + env(safe-area-inset-bottom,0px)) !important; }
          .sociality-shell[data-sociality-v24="true"] main { padding-left:8px !important; padding-right:8px !important; }
          .sociality-shell[data-sociality-v24="true"] .sociality-dock.sociality-dock-v17 { width:calc(100vw - 16px) !important; bottom:calc(6px + env(safe-area-inset-bottom,0px)) !important; }
          .sociality-shell[data-sociality-v24="true"] .sociality-dock-v17 > div { grid-template-columns:minmax(0,1fr) minmax(0,1fr) 54px minmax(0,1fr) minmax(0,1fr) !important; gap:2px !important; }
          .sociality-shell[data-sociality-v24="true"] .sociality-dock-v17 .sociality-create-button { width:48px !important; height:48px !important; }
          .sociality-shell[data-sociality-v24="true"] .fixed.inset-0[class*="z-"] > :is(section,article,div) { max-height:calc(100dvh - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px) - 16px) !important; overscroll-behavior:contain; }
          .sociality-shell[data-sociality-v24="true"] :is(input:not([type="checkbox"]):not([type="radio"]),textarea,select) { font-size:16px !important; }
        }
        @media(prefers-reduced-motion:reduce) { .sociality-shell[data-sociality-v24="true"] *, .sociality-shell[data-sociality-v24="true"] *::before, .sociality-shell[data-sociality-v24="true"] *::after { animation-duration:.01ms !important; transition-duration:.01ms !important; scroll-behavior:auto !important; } }
      `}</style>
      <style jsx global>{`
        /* SOCIALITY V26 — design tokens, balanced light mode and scoped personalisation. */
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] {
          --ui-page:#08090b; --ui-surface:#15191f; --ui-raised:#1c2128;
          --ui-text:#f8f9fa; --ui-ink:#f8f9fa; --ui-muted:#a3a9b2; --ui-border:#292f38;
          --sociality-accent:var(--sociality-accent,#8f8f8f);
          color:var(--ui-text)!important;
          background-color:var(--ui-page)!important;
        }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] {
          --ui-page:#f3f4f5; --ui-surface:#ffffff; --ui-raised:#f7f8fa;
          --ui-text:#17191d; --ui-ink:#17191d; --ui-muted:#646b75; --ui-border:#dfe2e7;
          color-scheme:light; color:var(--ui-text)!important; background-color:var(--ui-page)!important;
        }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="dark"] {
          color-scheme:dark; color:var(--ui-text)!important; background-color:var(--ui-page)!important;
        }
        html[data-sociality-theme="light"] { --ft-page:#f3f4f5; --ft-surface:#ffffff; --ft-card:#f7f8fa; --ft-border:#dfe2e7; --ft-text:#17191d; --ft-muted:#646b75; --ft-input:#ffffff; --ft-glass:rgba(255,255,255,.86); }
        html[data-sociality-theme="dark"] { --ft-page:#08090b; --ft-surface:#15191f; --ft-card:#1c2128; --ft-border:#292f38; --ft-text:#f8f9fa; --ft-muted:#a3a9b2; --ft-input:#15191f; --ft-glass:rgba(16,18,22,.78); }
        html[data-sociality-theme] body { background:var(--ft-page)!important; color:var(--ft-text)!important; }

        /* Neutralize the old blue-black/bright-white surfaces without recolouring media overlays. */
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] :is(header, main, aside) { color:var(--ui-text); }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] :is(main > section, main article:not(.reel-canvas-card), main aside > section, .sociality-shell-card) { border-color:var(--ui-border)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] main :is([class*="bg-[#171c26]"],[class*="bg-[#171923]"],[class*="bg-[#10151e]"],[class*="bg-[#111720]"],[class*="bg-[#202631]"],[class*="bg-[#1c222d]"],[class*="bg-[#242936]"],[class*="bg-[#222934]"],[class*="bg-[#191e28]"],[class*="bg-[#1a1f29]"],[class*="bg-[#131923]"],[class*="bg-[#141923]"]) { background-color:var(--ui-surface)!important; background-image:none!important; color:var(--ui-text)!important; border-color:var(--ui-border)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="dark"] main :is([class*="bg-[#171c26]"],[class*="bg-[#171923]"],[class*="bg-[#10151e]"],[class*="bg-[#111720]"],[class*="bg-[#202631]"],[class*="bg-[#1c222d]"],[class*="bg-[#242936]"],[class*="bg-[#222934]"],[class*="bg-[#191e28]"],[class*="bg-[#1a1f29]"],[class*="bg-[#131923]"],[class*="bg-[#141923]"]) { background-color:var(--ui-surface)!important; background-image:none!important; color:var(--ui-text)!important; border-color:var(--ui-border)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] main :is([class*="text-[#e8ecf4]"],[class*="text-[#f0f2f7]"],[class*="text-[#e7eaf2]"],[class*="text-[#c5cbd7]"],[class*="text-[#c1cad8]"],[class*="text-[#d4d9e3]"],[class*="text-white"]):not([data-keep-white="true"]) { color:var(--ui-text)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] main :is([class*="text-[#9daabc]"],[class*="text-[#9ba8ba]"],[class*="text-[#a1adbf]"],[class*="text-[#91a0b3]"],[class*="text-[#8f9bad]"],[class*="text-[#8794a8]"],[class*="text-[#8290a4]"]) { color:var(--ui-muted)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] main :is(input:not([type="checkbox"]):not([type="radio"]),textarea,select) { background:#fff!important; color:#17191d!important; border-color:var(--ui-border)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="dark"] main :is(input:not([type="checkbox"]):not([type="radio"]),textarea,select) { background:#15191f!important; color:#f8f9fa!important; border-color:var(--ui-border)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] :is(button,a,input,textarea,select):focus-visible { outline:2px solid var(--sociality-accent)!important; outline-offset:3px; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] svg { stroke-width:1.65; stroke-linecap:round; stroke-linejoin:round; shape-rendering:geometricPrecision; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .sociality-dock.sociality-dock-v17 { border-color:var(--ui-border)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] .sociality-dock.sociality-dock-v17 { background:rgba(255,255,255,var(--nav-glass-opacity,.72))!important; color:#17191d!important; border-color:rgba(23,25,29,.12)!important; box-shadow:0 16px 42px rgba(20,28,40,.12),inset 0 1px 0 rgba(255,255,255,.9)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="dark"] .sociality-dock.sociality-dock-v17 { background:rgba(16,18,22,var(--nav-glass-opacity,.72))!important; color:#f8f9fa!important; border-color:rgba(255,255,255,.13)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="light"] > header { background:rgba(255,255,255,.88)!important; border-color:var(--ui-border)!important; backdrop-filter:blur(24px) saturate(140%)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-visual-tone="dark"] > header { background:rgba(8,9,11,.82)!important; border-color:var(--ui-border)!important; backdrop-filter:blur(24px) saturate(140%)!important; }

        /* Per-page surface presets: selecting Default keeps the global wallpaper untouched. */
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-page-surface="mist"][data-visual-tone="light"] { --ui-page:#eaecf0; background-image:none!important; background-color:#eaecf0!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-page-surface="mist"][data-visual-tone="dark"] { --ui-page:#101216; background-image:none!important; background-color:#101216!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-page-surface="surface"][data-visual-tone="light"] { --ui-page:#f7f8fa; background-image:none!important; background-color:#f7f8fa!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-page-surface="surface"][data-visual-tone="dark"] { --ui-page:#15191f; background-image:none!important; background-color:#15191f!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-page-surface="contrast"][data-visual-tone="light"] { --ui-page:#e1e4e9; background-image:none!important; background-color:#e1e4e9!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-page-surface="contrast"][data-visual-tone="dark"] { --ui-page:#1c2128; background-image:none!important; background-color:#1c2128!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"]:is([data-page-surface="mist"],[data-page-surface="surface"],[data-page-surface="contrast"]) :is(.sociality-wallpaper-layer,.sociality-global-wallpaper) { display:none!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"][data-page="Réels"] { --ui-page:#000!important; --ui-text:#fff!important; background:#000!important; background-image:none!important; color:#fff!important; }

        /* Profile appearance designer: these options affect the actual profile card. */
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .profile-canvas-card { border-radius:var(--profile-card-radius,24px)!important; border-color:color-mix(in srgb,var(--profile-accent,#8f8f8f) 28%,var(--ui-border))!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .profile-canvas-card[data-profile-surface="soft"] { background:var(--ui-surface)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .profile-canvas-card[data-profile-surface="glass"] { background:color-mix(in srgb,var(--ui-surface) 82%,transparent)!important; backdrop-filter:blur(18px) saturate(135%); }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .profile-canvas-card[data-profile-surface="graphite"] { background:var(--ui-raised)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .profile-canvas-card[data-profile-layout="spotlight"] { box-shadow:0 18px 48px color-mix(in srgb,var(--profile-accent,#8f8f8f) 14%,transparent)!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .profile-canvas-card[data-profile-layout="minimal"] { box-shadow:none!important; }
        .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .profile-canvas-card [class*="text-[#a78bfa]"] { color:var(--profile-accent,#8f8f8f)!important; }
        .profile-design-preview[data-profile-surface="glass"] { background:rgba(120,130,145,.10); backdrop-filter:blur(18px); }
        .profile-design-preview[data-profile-surface="graphite"] { background:#1c2128; color:#f8f9fa; }
        .profile-design-preview[data-profile-surface="soft"] { background:var(--ui-raised,#f7f8fa); }
        .profile-design-preview[data-profile-layout="spotlight"] { border-radius:28px!important; box-shadow:0 10px 35px color-mix(in srgb,var(--profile-accent,#8f8f8f) 18%,transparent); }
        .profile-design-preview[data-profile-layout="minimal"] { border-radius:12px!important; }
        @media (max-width:640px) { .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] .profile-canvas-card { border-radius:20px!important; } }
        @media (prefers-reduced-motion:reduce) { .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] *, .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] *::before, .sociality-shell[data-sociality-v26="true" data-sociality-v31="true"] *::after { animation-duration:.01ms!important; transition-duration:.01ms!important; scroll-behavior:auto!important; } }

        /* V29: user-owned image wallpaper and editable design tokens. */
        .sociality-shell[data-wallpaper-active="true"] { background:transparent!important; background-image:none!important; }
        .sociality-shell[data-wallpaper-active="true"] .sociality-wallpaper-layer { display:block!important; position:fixed!important; inset:0!important; z-index:-1!important; overflow:hidden!important; pointer-events:none!important; }
        .sociality-shell[data-wallpaper-active="false"] .sociality-wallpaper-layer { display:none!important; }
        .sociality-shell[data-wallpaper-active="false"][data-wallpaper-style="custom"] { background-color:var(--personal-page,var(--ui-page,#08090b))!important; background-image:none!important; }
        .sociality-shell[data-custom-palette="true"] { --ui-page:var(--personal-page); --ui-surface:var(--personal-surface); --ui-raised:var(--personal-raised); --ui-text:var(--personal-text); --ui-muted:var(--personal-muted); --ui-border:var(--personal-border); --sociality-accent:var(--personal-active)!important; font-family:var(--sociality-font-family,system-ui,sans-serif)!important; font-size:calc(1rem * var(--sociality-font-scale,1)); }
        .sociality-shell[data-custom-palette="true"]:not([data-page="Réels"]) { color:var(--personal-text)!important; }
        .sociality-shell[data-custom-palette="true"]:not([data-page="Réels"]):not([data-wallpaper-active="true"]) { background-color:var(--personal-page)!important; }
        .sociality-shell[data-custom-palette="true"] :is(header, nav[aria-label], .sociality-dock) { border-color:var(--personal-border)!important; }
        .sociality-shell[data-custom-palette="true"] :is(main > section,main > article,main aside > section,main article:not(.reel-canvas-card)) { border-color:var(--personal-border)!important; }
        .sociality-shell[data-custom-palette="true"] :is([class*="bg-[#171c26]"],[class*="bg-[#15191f]"],[class*="bg-[#111620]"]) { background-color:var(--personal-surface)!important; }
        .sociality-shell[data-custom-palette="true"] :is([class*="bg-[#202631]"],[class*="bg-[#222934]"],[class*="bg-[#1c2128]"],[class*="bg-[#252b36]"]) { background-color:var(--personal-raised)!important; }
        .sociality-shell[data-custom-palette="true"] :is([class*="text-[#e8ecf4]"],[class*="text-[#f2f4f8]"],[class*="text-white"]) { color:var(--personal-text)!important; }
        .sociality-shell[data-custom-palette="true"] :is([class*="text-[#8f9bae]"],[class*="text-[#9daabc]"],[class*="text-[#a3a9b2]"]) { color:var(--personal-muted)!important; }
        .sociality-shell[data-custom-palette="true"] :is(svg,svg *) { stroke:var(--personal-icon); }
        .sociality-shell[data-custom-palette="true"] :is(input:not([type="checkbox"]):not([type="radio"]),textarea,select) { border-color:var(--personal-border)!important; color:var(--personal-text)!important; }
        .sociality-shell[data-custom-palette="true"] [class*="border-white/"] { border-color:var(--personal-border)!important; }
        .sociality-shell[data-custom-palette="true"] [class*="bg-white"]:not(img):not(video) { --tw-bg-opacity:.08; }
        .sociality-shell[data-custom-palette="true"] .sociality-wallpaper-theme-wash { background:linear-gradient(180deg,rgba(0,0,0,var(--wallpaper-protect,.18)),rgba(0,0,0,var(--wallpaper-protect,.18))); }
        .sociality-shell[data-custom-palette="true"] :is(button[class*="bg-white"],button[class*="bg-[#f8f9fa]"]) { background-color:var(--personal-button)!important; color:var(--personal-button-text)!important; }
        .sociality-shell[data-custom-palette="true"] :is(button[class*="bg-[#a78bfa]"],button[class*="bg-[#8f8f8f]"],button[aria-current="page"]) { background-color:var(--personal-active)!important; }
        .sociality-shell[data-custom-palette="true"] :is(hr,[role="separator"]) { border-color:var(--personal-separator)!important; background-color:var(--personal-separator)!important; }
        .sociality-shell[data-custom-design="true"] :is(button[class*="rounded-xl"],button[class*="rounded-2xl"],a[class*="rounded-xl"],a[class*="rounded-2xl"]) { border-radius:var(--sociality-button-radius,14px); }
        .sociality-shell[data-custom-design="true"] :is(button,input,textarea,select) { font-family:var(--sociality-font-family,system-ui,sans-serif)!important; }
        .sociality-shell[data-custom-design="true"] { font-family:var(--sociality-font-family,system-ui,sans-serif)!important; font-size:calc(1rem * var(--sociality-font-scale,1)); }
        .sociality-shell[data-custom-design="true"] :is(h1,h2,h3,h4) { font-family:var(--sociality-font-family,system-ui,sans-serif)!important; }
        .sociality-shell[data-custom-palette="true"] [class*="text-[#a78bfa]"] { color:var(--sociality-accent)!important; }
        @media (max-width:640px) { .sociality-shell[data-wallpaper-active="true"] .sociality-wallpaper-layer { position:fixed!important; } }
        .sociality-shell[data-visual-tone="dark"] .sociality-dock-v17 { background:color-mix(in srgb,#171c26 var(--nav-glass-strength,64%),transparent)!important; -webkit-backdrop-filter:blur(var(--nav-glass-blur,28px)) saturate(165%)!important; backdrop-filter:blur(var(--nav-glass-blur,28px)) saturate(165%)!important; }
        .sociality-shell[data-visual-tone="light"] .sociality-dock-v17 { background:color-mix(in srgb,#ffffff var(--nav-glass-strength,64%),transparent)!important; -webkit-backdrop-filter:blur(var(--nav-glass-blur,28px)) saturate(165%)!important; backdrop-filter:blur(var(--nav-glass-blur,28px)) saturate(165%)!important; }
        .sociality-shell[data-custom-palette="true"] .sociality-dock-v17 { background:color-mix(in srgb,var(--personal-surface) var(--nav-glass-strength,64%),transparent)!important; border-color:var(--personal-border)!important; color:var(--personal-text)!important; }
        .sociality-shell[data-custom-palette="true"] .sociality-dock-v17 button:not(.sociality-create-button), .sociality-shell[data-custom-palette="true"] .sociality-dock-v17 button[aria-current="page"] { color:var(--personal-text)!important; }
        .sociality-shell[data-custom-palette="true"] .sociality-dock-v17 button[aria-current="page"]::after { background:var(--personal-active)!important; }
      `}</style>
      <style jsx global>{`
        /* V35 — one coherent surface system, applied after legacy styling layers. */
        .sociality-shell[data-visual-tone="light"] {
          --ui-page:#F3F4F5 !important;
          --ui-surface:#FFFFFF !important;
          --ui-raised:#F7F8FA !important;
          --ui-text:#17191D !important;
          --ui-muted:#646B75 !important;
          --ui-border:#DFE2E7 !important;
          --adaptive-surface:#FFFFFF !important;
          --adaptive-raised:#F7F8FA !important;
          --adaptive-ink:#17191D !important;
          --adaptive-muted:#646B75 !important;
          --adaptive-border:#DFE2E7 !important;
          background-color:#F3F4F5 !important;
          color:#17191D !important;
        }
        .sociality-shell[data-visual-tone="dark"] {
          --ui-page:#08090B !important;
          --ui-surface:#101216 !important;
          --ui-raised:#15191F !important;
          --ui-text:#F8F9FA !important;
          --ui-muted:#A3A9B2 !important;
          --ui-border:#292F38 !important;
          --adaptive-surface:#15191F !important;
          --adaptive-raised:#1C2128 !important;
          --adaptive-ink:#F8F9FA !important;
          --adaptive-muted:#A3A9B2 !important;
          --adaptive-border:#292F38 !important;
          background-color:#08090B !important;
          color:#F8F9FA !important;
        }
        .sociality-shell[data-sociality-v26="true"][data-sociality-v31="true"][data-wallpaper-scope="global"][data-visual-tone="light"]:not([data-page="Réels"]) {
          background-image:var(--sociality-wallpaper) !important;
          background-size:cover !important;
          background-position:center top !important;
          background-repeat:no-repeat !important;
          background-attachment:scroll !important;
        }
        .sociality-shell[data-sociality-v26="true"][data-sociality-v31="true"][data-wallpaper-scope="global"][data-visual-tone="dark"]:not([data-page="Réels"]) {
          background-image:var(--sociality-wallpaper) !important;
          background-size:cover !important;
          background-position:center top !important;
          background-repeat:no-repeat !important;
          background-attachment:scroll !important;
        }
        .sociality-shell[data-wallpaper-scope="global"][data-wallpaper-style="design"] .sociality-wallpaper-layer,
        .sociality-shell[data-wallpaper-scope="global"][data-wallpaper-active="true"] .sociality-wallpaper-layer {
          display:block !important;
          visibility:visible !important;
        }
        .sociality-shell[data-wallpaper-scope="global"][data-wallpaper-style="design"] .sociality-wallpaper-layer > :is(div,svg,img,video) {
          visibility:visible !important;
        }
        .sociality-shell :is(h1,h2,h3,h4,p,span,label,button,input,textarea,select) {
          text-decoration-color:var(--ui-border);
        }
        .sociality-shell[data-visual-tone="light"] :is(input,textarea,select) {
          color:var(--ui-text);
          border-color:var(--ui-border);
        }
        .sociality-shell[data-visual-tone="dark"] :is(input,textarea,select) {
          color:var(--ui-text);
          border-color:var(--ui-border);
        }
        /* The wallpaper is a single viewport layer, never part of a page's horizontal transition. */
        .sociality-shell[data-sociality-v31="true"] {
          background-image:none !important;
          background-color:var(--ui-page) !important;
          background-position:initial !important;
          background-repeat:initial !important;
          background-size:auto !important;
          background-attachment:scroll !important;
        }
        .sociality-shell .sociality-global-wallpaper {
          position:fixed !important;
          inset:0 !important;
          z-index:0 !important;
          overflow:hidden !important;
          background-color:var(--ui-page,#08090b) !important;
          pointer-events:none !important;
          background-position:center center !important;
          background-repeat:no-repeat !important;
          background-size:cover !important;
          background-attachment:initial !important;
          transform:none !important;
        }
        .sociality-shell[data-page="Réels"] .sociality-global-wallpaper { display:none !important; }
        .sociality-shell:is([data-page-surface="mist"],[data-page-surface="surface"],[data-page-surface="contrast"]) .sociality-global-wallpaper { display:none !important; }
        .sociality-shell .sociality-wallpaper-theme-wash { pointer-events:none !important; }
      `}</style>
      {(["authenticated", "guest"].includes(serverAuthStatus)) && showBrandIntro && <SocialityFullscreenPortal><SocialityWelcomeIntro
        onContinue={() => {
          try {
            window.localStorage.setItem("sociality:first-run:v1:device:intro", "1");
            if (serverUserId) window.localStorage.setItem(`sociality:first-run:v1:${serverUserId}:intro`, "1");
          } catch {}
          setAlgoFirstRunInitialStep(0);
          setShowBrandIntro(false);
          setShowAlgoFirstRun(true);
        }}
        onSkip={() => {
          try {
            window.localStorage.setItem("sociality:first-run:v1:device:intro", "1");
            if (serverUserId) window.localStorage.setItem(`sociality:first-run:v1:${serverUserId}:intro`, "1");
          } catch {}
          setAlgoFirstRunInitialStep(3);
          setShowBrandIntro(false);
          setShowAlgoFirstRun(true);
        }}
      /></SocialityFullscreenPortal>}
      {(["authenticated", "guest"].includes(serverAuthStatus)) && showAlgoFirstRun && <SocialityFullscreenPortal><SocialityAlgoFirstRun key={`algo-first-run-${algoFirstRunInitialStep}-${algoFirstRunReplayOnly ? "replay" : "first"}`} initialStep={algoFirstRunInitialStep} replayOnly={algoFirstRunReplayOnly} onPresentationComplete={() => { setShowAlgoFirstRun(false); setAlgoFirstRunReplayOnly(false); }} onComplete={finishAlgoFirstRun}/></SocialityFullscreenPortal>}
      {toast && <div role="status" className="fixed bottom-24 left-1/2 z-[70] max-w-[calc(100%-28px)] -translate-x-1/2 rounded-full bg-[#111620] px-5 py-3 text-center text-xs font-bold text-white shadow-xl">{toast}</div>}
    </div>
  );
}
