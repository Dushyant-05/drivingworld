import App from '@/src/App';
import HomepageContent from '@/src/components/SEO/HomepageContent';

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
        id="videogame-jsonld"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(videoGameJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <App />
      <HomepageContent />
    </main>
  );
}


