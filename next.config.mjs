/** @type {import('next').NextConfig} */
const nextConfig = {
  // SOCIALITY uses authenticated Route Handlers for Neon and private media.
  // Static export disables the server API behavior required by these routes.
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
