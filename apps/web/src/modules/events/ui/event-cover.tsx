import Image from 'next/image';
import type { EventSummary } from '../api/feed';

const covers: Record<string, string> = {
  біг: 'run',
  'настільні ігри': 'games',
  концерти: 'music',
  фотографія: 'camera'
};

export function EventCover({ event, large = false }: { event: EventSummary; large?: boolean }) {
  const fallback = event.tags.map((tag) => covers[tag]).find(Boolean) ?? 'coffee';
  return (
    <Image
      alt=""
      src={event.coverUrl || `/covers/${fallback}.webp`}
      width={960}
      height={560}
      unoptimized={Boolean(event.coverUrl)}
      sizes={large ? '(min-width: 768px) 52vw, 100vw' : '96px'}
      className={large ? 'aspect-[12/7] w-full object-cover' : 'size-20 object-cover sm:size-24'}
    />
  );
}
