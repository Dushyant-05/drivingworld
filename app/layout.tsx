import type { Metadata, Viewport } from 'next';
import { Chakra_Petch, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

const chakraPetch = Chakra_Petch({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'OPENROAD — Mountain Highway Driving Simulator',
  description:
    'An open-world mountain highway driving simulator with realistic Rapier vehicle physics, dynamic cameras, and procedural 3D environments.',
  openGraph: {
    title: 'OPENROAD — Mountain Highway Driving Simulator',
    description:
      'An open-world mountain highway driving simulator with realistic Rapier vehicle physics, dynamic cameras, and procedural 3D environments.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'OPENROAD — Mountain Highway Driving Simulator',
    description:
      'An open-world mountain highway driving simulator with realistic Rapier vehicle physics, dynamic cameras, and procedural 3D environments.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${chakraPetch.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="bg-[#090C12] text-slate-100 antialiased selection:bg-amber-500/30 selection:text-amber-200 overflow-hidden" suppressHydrationWarning>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
