import Image from 'next/image';
import Link from 'next/link';

export const brandTagline = 'Створи свій ключ до локацій';
export const brandIcon = '/icon.svg?v=original';

export function Brand({ className = '' }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label={`LOKUA — ${brandTagline}`}
      className={`inline-flex min-w-0 items-center gap-3 focus-visible:outline-2 focus-visible:outline-accent ${className}`}
    >
      <Image
        src={brandIcon}
        alt=""
        width={44}
        height={44}
        className="size-10 shrink-0 sm:size-11"
        unoptimized
        loading="eager"
      />
      <span className="min-w-0">
        <span
          className="brand-wordmark block font-serif text-[1.85rem] leading-none font-extrabold tracking-[0.045em] sm:text-[2.1rem]"
          title="LO — локація, K — ключ, UA — Україна"
        >
          LO<span className="brand-key">K</span>UA
        </span>
        <span className="mt-1 block text-xs leading-snug font-medium text-muted sm:text-sm">
          {brandTagline}
        </span>
      </span>
    </Link>
  );
}
