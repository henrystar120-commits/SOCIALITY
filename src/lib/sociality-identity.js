/**
 * SOCIALITY Identity System (SIS)
 * Public identity is deliberately separate from authorization roles.
 * Changing an account type, subscription or badge never grants API permissions.
 */
export const ACCOUNT_TYPES = [
  { value: "personal", label: "Personnel", description: "Compte individuel de la communauté." },
  { value: "creator", label: "Créateur", description: "Compte orienté création et publication." },
  { value: "artist", label: "Artiste", description: "Musique, arts visuels, scène ou création." },
  { value: "professional", label: "Professionnel", description: "Indépendant, expert ou activité professionnelle." },
  { value: "business", label: "Entreprise", description: "Marque, commerce ou société." },
  { value: "advertiser", label: "Annonceur", description: "Marque ou organisation qui prépare des campagnes publicitaires." },
  { value: "media", label: "Média", description: "Publication, chaîne ou média éditorial." },
  { value: "organization", label: "Organisation", description: "Association, collectif ou communauté structurée." },
  { value: "institution", label: "Institution", description: "Établissement ou institution publique ou privée." },
  { value: "student", label: "Étudiant", description: "Compte destiné à la vie et aux communautés étudiantes." },
  { value: "public_figure", label: "Personnalité publique", description: "Présence publique ou notoriété reconnue." },
  { value: "official", label: "Compte officiel", description: "Compte représentant officiellement une entité." },
];

export const SUBSCRIPTION_TIERS = [
  { value: "free", label: "SOCIALITY Free", description: "Accès aux fonctionnalités essentielles." },
  { value: "premium", label: "SOCIALITY Premium", description: "Personnalisation et outils avancés." },
  { value: "creator_premium", label: "Creator Premium", description: "Outils et statistiques créateur avancés." },
  { value: "business_premium", label: "Business Premium", description: "Outils professionnels et de marque." },
  { value: "advertiser_premium", label: "Advertiser Premium", description: "Outils de gestion publicitaire." },
  { value: "creator_elite", label: "Creator Elite", description: "Programme avancé pour créateurs sélectionnés." },
];

export const IDENTITY_BADGES = [
  { key: "founder", label: "Fondateur", description: "Reconnaissance de la fondation de SOCIALITY.", icon: "crown", style: "founder", restricted: true },
  { key: "cofounder", label: "Cofondateur", description: "Reconnaissance de la cofondation de SOCIALITY.", icon: "crown", style: "cofounder", restricted: true },
  { key: "tester", label: "Testeur", description: "Participe aux campagnes de test et aux retours produit.", icon: "pulse", style: "tester" },
  { key: "tester_premium", label: "Testeur Premium", description: "Membre d'un programme de test prioritaire avec accès anticipé.", icon: "nova", style: "tester-premium" },
  { key: "ambassador", label: "Ambassadeur", description: "Représente SOCIALITY dans un programme ambassadeur.", icon: "crown", style: "ambassador" },
  { key: "partner", label: "Partenaire officiel", description: "Partenaire reconnu par SOCIALITY.", icon: "crown", style: "partner" },
  { key: "official", label: "Compte officiel", description: "Compte officiellement reconnu par SOCIALITY.", icon: "crown", style: "official", restricted: true },
  { key: "verified", label: "Vérifié", description: "Identité ou représentation vérifiée par SOCIALITY.", icon: "check", style: "verified" },
];

export const ROLE_BADGES = {
  admin: { key: "admin", label: "Administrateur", description: "Rôle de gestion SOCIALITY attribué côté serveur.", icon: "shield", style: "admin" },
  super_admin: { key: "super_admin", label: "Super-administrateur", description: "Rôle de contrôle principal attribué côté serveur.", icon: "shield-star", style: "super-admin" },
  semi_admin: { key: "semi_admin", label: "Semi-administrateur", description: "Rôle de gestion limité attribué côté serveur.", icon: "shield", style: "semi-admin" },
};

export const SUBSCRIPTION_BADGES = {
  premium: { key: "premium", label: "SOCIALITY Premium", icon: "diamond", style: "premium" },
  creator_premium: { key: "creator_premium", label: "Creator Premium", icon: "diamond", style: "creator-premium" },
  business_premium: { key: "business_premium", label: "Business Premium", icon: "diamond", style: "business-premium" },
  advertiser_premium: { key: "advertiser_premium", label: "Advertiser Premium", icon: "diamond", style: "advertiser-premium" },
  creator_elite: { key: "creator_elite", label: "Creator Elite", icon: "nova", style: "creator-elite" },
};

export const ACCOUNT_TYPE_KEYS = new Set(ACCOUNT_TYPES.map((item) => item.value));
export const SUBSCRIPTION_TIER_KEYS = new Set(SUBSCRIPTION_TIERS.map((item) => item.value));
export const IDENTITY_BADGE_KEYS = new Set(IDENTITY_BADGES.map((item) => item.key));

export function resolveIdentityBadges(identity = {}) {
  const raw = Array.isArray(identity.identityBadges)
    ? identity.identityBadges
    : Array.isArray(identity.identity_badges)
      ? identity.identity_badges
      : [];
  const keys = new Set(raw.map((value) => typeof value === "string" ? value : value?.key).filter((key) => IDENTITY_BADGE_KEYS.has(key)));
  if (identity.verificationStatus === "verified" || identity.verification_status === "verified") keys.add("verified");
  const role = String(identity.role || "").toLowerCase().replace(/[\s-]+/g, "_");
  if (role === "admin") keys.add("admin");
  if (["super_admin", "superadmin"].includes(role)) keys.add("super_admin");
  if (["semi_admin", "semiadmin"].includes(role)) keys.add("semi_admin");
  const tier = identity.subscriptionTier || identity.subscription_tier || "free";
  if (tier && tier !== "free" && SUBSCRIPTION_BADGES[tier]) keys.add(tier);
  const priority = ["super_admin", "admin", "semi_admin", "founder", "cofounder", "official", "ambassador", "partner", "tester_premium", "tester", "verified", "creator_elite", "business_premium", "advertiser_premium", "creator_premium", "premium"];
  return [...keys].sort((a, b) => priority.indexOf(a) - priority.indexOf(b));
}

export function getIdentityBadgeDefinition(key) {
  return IDENTITY_BADGES.find((item) => item.key === key) || ROLE_BADGES[key] || SUBSCRIPTION_BADGES[key] || null;
}
