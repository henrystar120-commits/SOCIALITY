/** @type {import('next').NextConfig} */
const nextConfig = {
  // PostgreSQL is loaded only by server routes and must stay external.
  serverExternalPackages: ['pg'],
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
      { protocol: 'http', hostname: 'localhost' },
    ],
  },
  // Keep the runtime behavior used by the SOCIALITY repository baseline.
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: { root: process.cwd() },
};

export default nextConfig;
