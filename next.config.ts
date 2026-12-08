import type {NextConfig} from 'next';
import {PHASE_DEVELOPMENT_SERVER} from 'next/constants';

export default function nextConfig(phase: string): NextConfig {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    trailingSlash: true,
    reactStrictMode: true,
    typescript: {
      ignoreBuildErrors: false,
    },
    async redirects() {
      return [
        {
          source: '/',
          has: [{ type: 'host', value: 'www.drivingworld.xyz' }],
          destination: 'https://drivingworld.xyz/',
          permanent: true,
        },
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'www.drivingworld.xyz' }],
          destination: 'https://drivingworld.xyz/:path+',
          permanent: true,
        },
      ];
    },
    // Allow access to remote image placeholder.
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**', // This allows any path under the hostname
        },
      ],
    },
    output: 'standalone',
    experimental: {
      optimizePackageImports: ['lucide-react', '@react-three/drei', 'three'],
    },
    webpack: (config, {dev}) => {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      if (dev && process.env.DISABLE_HMR === 'true') {
        config.watchOptions = {
          ignored: /.*/,
        };
      }
      return config;
    },
  };
}
