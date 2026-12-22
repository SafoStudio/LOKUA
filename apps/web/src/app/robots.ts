import type { MetadataRoute } from 'next';
import { absoluteUrl, indexingEnabled } from '@/shared/seo/site';

export default function robots(): MetadataRoute.Robots {
  return indexingEnabled
    ? {
        rules: {
          userAgent: '*',
          allow: ['/', '/api/v1/media/images/'],
          disallow: ['/api/', '/health', '/ready']
        },
        sitemap: absoluteUrl('/sitemap.xml')
      }
    : { rules: { userAgent: '*', disallow: '/' } };
}
