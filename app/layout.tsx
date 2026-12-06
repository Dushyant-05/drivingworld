import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/react';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://drivingworld.xyz'),
  applicationName: 'DrivingWorld',
  title: {
    default: 'DrivingWorld – Free Open World Driving Simulator',
    template: '%s | DrivingWorld',
  },
  description:
    'Explore a vast open world in DrivingWorld, a free 3D browser driving simulator featuring scenic mountain roads, highways, villages, forests, countryside and realistic vehicle physics. Play online without downloading.',
  alternates: {
    canonical: 'https://drivingworld.xyz/',
  },
  openGraph: {
    type: 'website',
    siteName: 'DrivingWorld',
    title: 'DrivingWorld – Free Open World Driving Simulator',
    description:
      'Explore a vast open world in DrivingWorld, a free 3D browser driving simulator featuring scenic mountain roads, highways, villages, forests, countryside and realistic vehicle physics. Play online without downloading.',
    url: 'https://drivingworld.xyz/',
    images: [
      {
        url: '/icon-512.png',
        width: 512,
        height: 512,
        alt: 'DrivingWorld',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'DrivingWorld – Free Open World Driving Simulator',
    description:
      'Explore a vast open world in DrivingWorld, a free 3D browser driving simulator featuring scenic mountain roads, highways, villages, forests, countryside and realistic vehicle physics. Play online without downloading.',
    images: ['/icon-512.png'],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'DrivingWorld',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#090C12',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        className="bg-[#090C12] text-slate-100 antialiased selection:bg-amber-500/30 selection:text-amber-200 overflow-x-hidden min-h-screen"
        suppressHydrationWarning
      >
        {children}
        <Analytics />
      </body>
    </html>
  );
}
