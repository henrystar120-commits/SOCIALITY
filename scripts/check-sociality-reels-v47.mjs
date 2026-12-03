import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (file) => readFile(resolve(root, file), "utf8");
const failures = [];
const requireText = (source, token, label) => {
  if (!source.includes(token)) failures.push(`${label} : élément manquant (${token}).`);
};

const [page, route, packageText] = await Promise.all([
  read("src/app/page.js"),
  read("src/app/api/reels/route.js"),
  read("package.json"),
]);
const pkg = JSON.parse(packageText);

requireText(route, 'export async function GET(request)', "API Réels GET");
requireText(route, "sociality_post_media", "Filtrage serveur sur les médias vidéo");
requireText(route, "p.visibility='public'", "Visibilité publique des Réels");
requireText(route, "sociality_follows", "Contrôle des abonnements pour les Réels privés");
requireText(route, "sociality_close_friends", "Contrôle des amis proches");
requireText(page, 'socialityRequest("/api/reels?limit=18"', "Chargement serveur paginé du flux Réels");
requireText(page, "setReelsRetryToken", "Nouvelle tentative sans actualisation complète");
requireText(page, "Cette vidéo ne peut pas être lue.", "État d'erreur local du lecteur vidéo");
requireText(page, 'preload={index === activeReelIndex ? "auto" : index === activeReelIndex + 1 ? "metadata" : "none"}', "Préchargement du Réel actif et du suivant");
const reelsStart = page.indexOf('{page === "Réels" && <section');
const messagesStart = page.indexOf('{page === "Messages" && <>', reelsStart);
if (reelsStart < 0 || messagesStart < 0) {
  failures.push("Impossible d'isoler le rendu React de la page Réels pour son contrôle anti-régression.");
} else {
  const reelsMarkup = page.slice(reelsStart, messagesStart);
  if (/saved\s*\[\s*post\s*\.\s*id\s*\]/.test(reelsMarkup)) {
    failures.push("Régression détectée : la carte Réel référence post.id au lieu de reel.id (ReferenceError).");
  }
  requireText(reelsMarkup, "saved[reel.postId] ?? reel.savedByMe", "État initial et identifiant serveur du favori sur la carte Réel");
  requireText(reelsMarkup, "toggleReelSave(reel)", "Action serveur de favoris Réels");
}
if (!pkg.scripts?.prebuild?.includes("check-sociality-reels-v47.mjs")) failures.push("Le contrôle V47 n'est pas raccordé à prebuild.");

if (failures.length) {
  console.error("SOCIALITY_REELS_V47_CHECK: FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("SOCIALITY_REELS_V47_CHECK: OK — route vidéo, visibilité, récupération et prévention de la régression d'affichage contrôlées.");
