import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'DrivingWorld – Free Open World Driving Simulator',
    short_name: 'DrivingWorld',
    description:
      'Explore a vast open world in a 3D driving simulator. Experience realistic vehicle physics, scenic roads, immersive environments and free browser-based driving.',
    start_url: '/',
    display: 'standalone',
    background_color: '#090C12',
    theme_color: '#090C12',
    icons: [
      {
        src: '/favicon-48x48.png',
        sizes: '48x48',
        type: 'image/png',
      },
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
