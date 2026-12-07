import './globals.css';

export const metadata = {
  title: 'Sociality — Réseau social moderne',
  description: 'Sociality — partage, découvre et échange dans ton univers.',
  manifest: '/manifest.json',
  icons: { icon: '/icon.svg' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#09090b',
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr" className="dark">
      <body className="min-h-screen bg-surface-950 text-surface-50 antialiased">
        {children}
      </body>
    </html>
  );
}
