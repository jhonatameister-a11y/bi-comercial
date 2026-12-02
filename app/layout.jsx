import { Suspense } from 'react';
import './globals.css';
import Pending from './pending';

export const metadata = { title: 'BI Comercial · V4 Carvalho & Co' };
export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR" data-side="open" suppressHydrationWarning>
      <head>
        {/* Aplica o estado do menu antes de pintar a tela (sem piscar). */}
        <script dangerouslySetInnerHTML={{ __html: "try{var m=matchMedia('(max-width: 900px)').matches;document.documentElement.dataset.side=m?'closed':(localStorage.getItem('bi-side')||'open')}catch(e){}" }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body><Suspense fallback={null}><Pending /></Suspense>{children}</body>
    </html>
  );
}
