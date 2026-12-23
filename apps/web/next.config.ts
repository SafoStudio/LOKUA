import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const nextConfig: NextConfig = {
  ...(process.env.NEXT_STANDALONE === '1'
    ? {
        output: 'standalone',
        outputFileTracingRoot: resolve(import.meta.dirname, '../..')
      }
    : {}),
  images: { qualities: [75, 90] },
  agentRules: false,
  experimental: { agentUpgrade: false },
  async rewrites() {
    const assets = process.env.PUBLIC_ASSETS_ORIGIN ?? 'http://localhost:9000/lokua-assets';
    const apiOrigin = process.env.API_ORIGIN || 'http://localhost:3003';
    return [
      { source: '/health', destination: apiOrigin + '/health' },
      { source: '/ready', destination: apiOrigin + '/ready' },
      {
        source: '/api/v1/:path*',
        destination: (process.env.API_ORIGIN || 'http://localhost:3003') + '/api/v1/:path*'
      },
      {
        source: '/api/events/map',
        destination: (process.env.API_ORIGIN || 'http://localhost:3003') + '/api/v1/events/map'
      },
      {
        source: '/covers/:name.webp',
        destination: `${assets.replace(/\/$/, '')}/covers/:name.webp`
      }
    ];
  }
};

export default nextConfig;
