import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'DrivingWorld – Free Open World Driving Simulator',
    short_name: 'DrivingWorld',
    description:
      'Explore a free 3D open-world driving simulator. Drive through scenic roads, forests, villages and highways directly in your browser.',
    start_url: '/',
    display: 'standalone',
    background_color: '#090C12',
    theme_color: '#090C12',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/favicon.ico',
        sizes: '48x48 32x32 16x16',
        type: 'image/x-icon',
      },
    ],
  };
}
