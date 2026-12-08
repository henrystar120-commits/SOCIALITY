/** @type {import('next').NextConfig} */
const nextConfig = {
  // SOCIALITY utilise des routes API dynamiques et authentifiées.
  // Le pilote PostgreSQL reste externe au bundling Next.js.
  serverExternalPackages: ['pg'],

  // Configuration du cache Next.js.
  cacheComponents: false,

  // Préservation de la navigation actuelle.
  partialPrefetching: false,

  // Configuration native de Turbopack.
  // Aucun loader CSS personnalisé : PostCSS gère Tailwind CSS.
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;