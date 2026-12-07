import App from '@/src/App';

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'DrivingWorld',
  alternateName: ['Driving World', 'DrivingWorld Simulator'],
  url: 'https://drivingworld.xyz/',
  description:
    'Free open world 3D driving simulator with realistic vehicle physics, scenic mountain roads, and highways.',
} as const;

const videoGameJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'VideoGame',
  name: 'DrivingWorld',
  url: 'https://drivingworld.xyz/',
  description:
    'Explore a vast open world in DrivingWorld, a free 3D browser driving simulator featuring scenic mountain roads, highways, villages, forests, countryside and realistic vehicle physics. Play online without downloading.',
  genre: 'Driving Simulator',
  gamePlatform: 'Web Browser',
  isAccessibleForFree: true,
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


