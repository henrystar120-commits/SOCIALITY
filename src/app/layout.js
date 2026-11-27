import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./auth.css";

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "SOCIALITY — Le lien en version plus humaine",
  description: "Connectez-vous au monde, partagez vos moments et créez vos connexions.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="fr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}
