import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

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
    <html lang="en">
      <body
        className="bg-[#090C12] text-slate-100 antialiased selection:bg-amber-500/30 selection:text-amber-200 overflow-hidden"
        suppressHydrationWarning
      >
        {children}
        <Analytics />
      </body>
    </html>
  );
}
