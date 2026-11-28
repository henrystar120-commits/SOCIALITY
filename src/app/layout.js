import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./auth.css";
import "./sociality-design-refresh.css";

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#102f36" };

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata = {
  title: "SOCIALITY — Le lien en version plus humaine",
  description: "Connecte-toi au monde, partage tes moments et crée tes connexions.",
  applicationName: "SOCIALITY",
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
