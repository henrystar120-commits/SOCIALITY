/** @type {import('next').NextConfig} */
const nextConfig = {
  // SOCIALITY uses server-side Route Handlers and PostgreSQL. Do not use
  // static export: Next.js must keep its Node.js server runtime on Vercel.
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
