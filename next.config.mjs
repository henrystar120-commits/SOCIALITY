/** @type {import('next').NextConfig} */
const nextConfig = {
  // SOCIALITY needs dynamic Route Handlers for authenticated APIs.
  // Keep PostgreSQL's native Node.js driver outside Next.js bundling.
  serverExternalPackages: ['pg'],
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
