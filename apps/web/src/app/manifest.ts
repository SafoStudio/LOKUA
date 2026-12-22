import type { MetadataRoute } from 'next';
import { siteDescription, siteName, siteTitle } from '@/shared/seo/site';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteTitle,
    short_name: siteName,
    description: siteDescription,
    lang: 'uk',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f2f7fa',
    theme_color: '#163847',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
    ]
  };
}
