import Image from 'next/image';
import type { EventSummary } from '../api/feed';

const covers: Record<string, string> = {
  біг: 'run',
  'настільні ігри': 'games',
  концерти: 'music',
  фотографія: 'camera'
};

type CoverVariant = 'thumbnail' | 'featured' | 'detail';

const coverSizes: Record<CoverVariant, string> = {
  // A landscape source needs extra pixels horizontally when cropped into a square.
  thumbnail: '(min-width: 640px) 168px, 140px',
  featured:
    '(min-width: 1152px) 545px, (min-width: 768px) calc(52.4vw - 59px), (min-width: 640px) calc(100vw - 80px), calc(100vw - 40px)',
  detail:
    '(min-width: 1280px) 512px, (min-width: 768px) 672px, (min-width: 640px) calc(100vw - 80px), calc(100vw - 40px)'
};

const coverClasses: Record<CoverVariant, string> = {
  thumbnail: 'size-20 shrink-0 object-cover sm:size-24',
  featured: 'h-full w-full object-cover',
  detail: 'aspect-[12/7] w-full object-cover'
};

export function EventCover({
  event,
  variant = 'thumbnail',
  eager = variant !== 'thumbnail'
}: {
  event: EventSummary;
  variant?: CoverVariant;
  eager?: boolean;
}) {
  const fallback = event.tags.map((tag) => covers[tag]).find(Boolean) ?? 'coffee';
  return (
    <Image
      alt={variant === 'detail' && event.coverUrl ? `Обкладинка події «${event.title}»` : ''}
      src={event.coverUrl || `/covers/${fallback}.webp`}
      width={960}
      height={560}
      unoptimized={Boolean(event.coverUrl)}
      sizes={coverSizes[variant]}
      quality={90}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={variant !== 'thumbnail' ? 'high' : undefined}
      className={coverClasses[variant]}
    />
  );
}
