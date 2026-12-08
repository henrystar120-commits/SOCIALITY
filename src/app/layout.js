import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./auth.css";
import "./sociality-design-refresh.css";
import "./sociality-beta-v1.css";
import "./sociality-beta-launch-v49.css";
import "./sociality-topbar-v70-refresh.css";
import "./sociality-mobile-native-v1.css";
import "./sociality-mobile-native-v2.css";
import "./sociality-mobile-unified-v72.css";
import "./sociality-mobile-da-v83.css";
import "./sociality-professional-glass-v108.css";
import "./sociality-nextgen-v109.css";
import "./sociality-nextgen-v110.css";
import PwaInstallPrompt from "./pwa-install-prompt.jsx";

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#080a0e" };

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata = {
  title: "SOCIALITY — More than social. It's your world.",
  description: "SOCIALITY réunit créateurs, communautés, vidéos et conversations dans un même univers social.",
  applicationName: "SOCIALITY",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "SOCIALITY",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/sociality-pwa-192.png", sizes: "192x192", type: "image/png" },
      { url: "/sociality-pwa-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "192x192", type: "image/png" }],
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}<PwaInstallPrompt /></body>
    </html>
  );
}
