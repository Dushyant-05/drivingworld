import type { Metadata, Viewport } from 'next';
import { Chakra_Petch, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

const chakraPetch = Chakra_Petch({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-chakra-petch',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://drivingworld.xyz'),
  applicationName: 'DrivingWorld',
  title: {
    default: 'DrivingWorld – Free Open World 3D Driving Simulator',
    template: '%s | DrivingWorld',
  },
  description:
    'Explore a vast open world in DrivingWorld, a free 3D browser driving simulator with scenic mountain roads, highways, villages, and realistic physics.',
  alternates: {
    canonical: 'https://drivingworld.xyz/',
  },
  openGraph: {
    type: 'website',
    siteName: 'DrivingWorld',
    title: 'DrivingWorld – Free Open World 3D Driving Simulator',
    description:
      'Explore a vast open world in DrivingWorld, a free 3D browser driving simulator with scenic mountain roads, highways, villages, and realistic physics.',
    url: 'https://drivingworld.xyz/',
    images: [
      {
        url: 'https://drivingworld.xyz/drivingworld-og.png',
        width: 1200,
        height: 630,
        alt: 'DrivingWorld – Free Open World Driving Simulator featuring an off-road SUV on a scenic mountain highway',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'DrivingWorld – Free Open World 3D Driving Simulator',
    description:
      'Explore a vast open world in DrivingWorld, a free 3D browser driving simulator with scenic mountain roads, highways, villages, and realistic physics.',
    images: ['https://drivingworld.xyz/drivingworld-og.png'],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48x48.png', sizes: '48x48', type: 'image/png' },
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
    <html
      lang="en"
      className={`${chakraPetch.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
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
