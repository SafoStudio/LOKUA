import { EventList } from '@/modules/events/ui/event-list';
import { connection } from 'next/server';
import Link from 'next/link';
import { Brand } from '@/shared/ui/brand';

export default async function Home() {
  await connection();
  return (
    <main className="page-shell">
      <header className="flex items-center gap-3 py-5">
        <Brand />
        <Link
          href="/account"
          className="action-link ml-auto max-sm:hidden text-sm font-medium tracking-normal"
        >
          Мої події
        </Link>
      </header>
      <h1 className="sr-only">Афіша подій</h1>
      <EventList />
    </main>
  );
}
