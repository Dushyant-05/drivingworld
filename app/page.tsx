import App from '@/src/App';

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'DrivingWorld',
  alternateName: ['Driving World', 'DrivingWorld Simulator'],
  url: 'https://drivingworld.xyz/',
  description:
    'Explore a vast open world in a 3D driving simulator. Experience realistic vehicle physics, scenic roads, immersive environments and free browser-based driving.',
} as const;

const videoGameJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'VideoGame',
  name: 'DrivingWorld',
  url: 'https://drivingworld.xyz/',
  image: 'https://drivingworld.xyz/drivingworld-og.png',
  description:
    'Explore a vast open world in a 3D driving simulator. Experience realistic vehicle physics, scenic roads, immersive environments and free browser-based driving.',
  genre: 'Driving Simulator',
  applicationCategory: 'Game',
  gamePlatform: 'Web Browser',
  operatingSystem: 'Web Browser',
  inLanguage: 'en',
  isAccessibleForFree: true,
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
} as const;

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#090C12] text-slate-100">
      <script
        id="website-jsonld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(websiteJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <script
        id="videogame-jsonld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(videoGameJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <App />
    </main>
  );
}


