'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
const links = [
  ['/', 'Афіша'],
  ['/account', 'Мої події']
] as const;

export function MobileNav() {
  const path = usePathname();
  if (path !== '/' && !path.startsWith('/account') && !path.startsWith('/events/')) return null;
  return (
    <nav
      aria-label="Основна навігація"
      className="sticky bottom-0 z-30 flex border-t border-rule bg-paper pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      {links.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={
            path === href ? 'page' : href === '/account' && path.startsWith('/account/') ? 'location' : undefined
          }
          className="flex min-h-12 flex-1 items-center justify-center text-muted aria-[current=page]:font-semibold aria-[current=page]:text-accent aria-[current=location]:font-semibold aria-[current=location]:text-accent"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
