import type { Metadata } from 'next';

const configuredUrl = process.env.SITE_URL?.trim();
const origin = new URL(configuredUrl || 'http://localhost:5173');

if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
  throw new Error('SITE_URL must be an HTTP(S) site origin');
}

export const siteUrl = new URL(origin.origin);
export const siteName = 'LOKUA';
export const siteTitle = 'LOKUA — Афіша подій';
export const siteDescription =
  'Знаходьте найближчі події наживо й онлайн, знайомтеся з людьми та створюйте власні зустрічі в афіші LOKUA.';
export const indexingEnabled =
  Boolean(configuredUrl) &&
  process.env.NODE_ENV === 'production' &&
  siteUrl.protocol === 'https:' &&
  !['localhost', '127.0.0.1', '[::1]'].includes(siteUrl.hostname);

export const privateRobots: Metadata['robots'] = { index: false, follow: false };
export const publicRobots: Metadata['robots'] = indexingEnabled
  ? { index: true, follow: true, 'max-image-preview': 'large' }
  : privateRobots;

export const socialImage = {
  url: '/social-card.png',
  width: 1200,
  height: 630,
  alt: 'LOKUA — Афіша подій'
};

export function absoluteUrl(path: string) {
  return new URL(path, siteUrl).href;
}

export function publicPageMetadata({
  path,
  title,
  description,
  image = socialImage
}: {
  path: string;
  title: string;
  description: string;
  image?: { url: string; alt: string; width?: number; height?: number };
}): Metadata {
  const socialTitle = path === '/' ? title : `${title} · ${siteName}`;
  return {
    title: path === '/' ? { absolute: title } : title,
    description,
    alternates: { canonical: absoluteUrl(path) },
    robots: publicRobots,
    openGraph: {
      type: 'website',
      siteName,
      locale: 'uk_UA',
      url: absoluteUrl(path),
      title: socialTitle,
      description,
      images: [image]
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
      images: [image]
    }
  };
}
