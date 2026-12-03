export default function manifest() {
  return {
    id: "/",
    name: "SOCIALITY — Le lien en version plus humaine",
    short_name: "SOCIALITY",
    description: "Connecte-toi au monde, partage tes moments et crée tes connexions.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#080a0e",
    theme_color: "#080a0e",
    categories: ["social", "communication"],
    icons: [
      { src: "/sociality-pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/sociality-pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/sociality-pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
    ],
    shortcuts: [
      { name: "Accueil SOCIALITY", short_name: "Accueil", url: "/", icons: [{ src: "/sociality-pwa-192.png", sizes: "192x192" }] }
    ]
  };
}
