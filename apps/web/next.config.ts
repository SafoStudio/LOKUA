import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  async rewrites() {
    const assets = process.env.PUBLIC_ASSETS_ORIGIN ?? 'http://localhost:9000/lokua-assets';
    return [
      {
        source: '/covers/:name.webp',
        destination: `${assets.replace(/\/$/, '')}/covers/:name.webp`
      }
    ];
  }
};

export default nextConfig;
