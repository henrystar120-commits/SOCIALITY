"use client";

import { getIdentityBadgeDefinition, resolveIdentityBadges } from "../lib/sociality-identity.js";

function BadgeGlyph({ icon = "crown" }) {
  if (icon === "shield") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 20 6v5.4c0 5.2-3.4 8.6-8 10.1-4.6-1.5-8-4.9-8-10.1V6l8-3.2Z"/><path d="m8.6 11.8 2.1 2.1 4.8-4.8"/></svg>;
  if (icon === "shield-star") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 20 6v5.4c0 5.2-3.4 8.6-8 10.1-4.6-1.5-8-4.9-8-10.1V6l8-3.2Z"/><path d="m12 7.3 1.2 2.5 2.8.4-2 2 .5 2.8-2.5-1.3-2.5 1.3.5-2.8-2-2 2.8-.4L12 7.3Z"/></svg>;
  if (icon === "check") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19.5 6.8"/></svg>;
  if (icon === "pulse") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12h4l2.2-6 4.1 12 2.1-6h6.6"/><circle cx="12" cy="12" r="10"/></svg>;
  if (icon === "nova") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 2.3 6.2L21 10.5l-6.7 2.3L12 20l-2.3-7.2L3 10.5l6.7-2.3L12 2Z"/><path d="m19 16 .9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/></svg>;
  if (icon === "diamond") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5 7 3h10l4 5.5L12 21 3 8.5Z"/><path d="M3 8.5h18M7 3l5 18 5-18M7 3l-4 5.5M17 3l4 5.5"/></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 8 4.5 3L12 4l4.5 7L21 8l-2 12H5L3 8Z"/><path d="M5 17h14"/></svg>;
}

export function IdentityBadge({ badgeKey, compact = true }) {
  const badge = getIdentityBadgeDefinition(badgeKey);
  if (!badge) return null;
  return (
    <span
      className={`sis-badge sis-badge--${badge.style}${compact ? " sis-badge--compact" : ""}`}
      title={badge.description || badge.label}
      aria-label={badge.label}
      role="img"
      data-sis-badge={badge.key}
    >
      <span className="sis-badge__glyph"><BadgeGlyph icon={badge.icon}/></span>
      {!compact && <span className="sis-badge__label">{badge.label}</span>}
    </span>
  );
}

export function IdentityBadgeList({ identity, compact = true, limit = 5, className = "" }) {
  const allKeys = resolveIdentityBadges(identity || {});
  const keys = compact ? allKeys.slice(0, 1) : allKeys.slice(0, limit);
  if (!keys.length) return null;
  const hiddenCount = Math.max(0, allKeys.length - keys.length);
  const hiddenLabels = allKeys.slice(keys.length).map((key) => getIdentityBadgeDefinition(key)?.label).filter(Boolean);
  return <span className={`sis-badges ${className}`} aria-label={`Distinctions SOCIALITY : ${allKeys.map((key) => getIdentityBadgeDefinition(key)?.label).filter(Boolean).join(", ")}`}>
    {keys.map((key) => <IdentityBadge key={key} badgeKey={key} compact={compact}/>) }
    {compact && hiddenCount > 0 && <span className="sis-badge-count" title={hiddenLabels.join(" · ")} aria-label={`${hiddenCount} autre distinction${hiddenCount > 1 ? "s" : ""}`}>+{hiddenCount}</span>}
  </span>;
}

export function IdentityTypePill({ accountType }) {
  const labels = {
    personal: "Personnel", creator: "Créateur", artist: "Artiste", professional: "Professionnel",
    business: "Entreprise", advertiser: "Annonceur", media: "Média", organization: "Organisation", institution: "Institution",
    public_figure: "Personnalité publique", official: "Compte officiel", student: "Étudiant",
  };
  const label = labels[accountType];
  return label && accountType !== "personal" ? <span className={`sis-type-pill sis-type-pill--${accountType}`} title={`Catégorie de compte : ${label}`}>{label}</span> : null;
}
