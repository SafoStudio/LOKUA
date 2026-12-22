'use client';
import { Loader } from '@/shared/ui/loader';
import { useState, useTransition } from 'react';
import dynamic from 'next/dynamic';
import { Button } from '@/shared/ui/controls';
import { EventCard } from './event-card';
import { CreateLink } from '@/modules/account/session';
import { feedSchema, type FeedPage, type MapCity } from '../api/event-schemas';
import { FeedFilters } from './feed-filters';
import { useResource } from '@/shared/api/member';
import { api } from '@/shared/api/member';

const EventMap = dynamic(() => import('./event-map'), {
  ssr: false,
  loading: () => (
    <div className="grid h-[64svh] min-h-80 place-items-center border border-rule text-muted">
      <Loader />
    </div>
  )
});

export function EventCatalog({
  initial,
  cities,
  member = false
}: {
  initial: FeedPage;
  cities: MapCity[];
  member?: boolean;
}) {
  const [mapVisible, setMapVisible] = useState(false);
  const [query, setQuery] = useState('');
  const prefix = '/api/v1/events?limit=6&';
  const filtered = useResource(query ? prefix + query : null, {
    keepPreviousData: true,
    schema: feedSchema
  });
  const profile = useResource<{ data: { cityId: string | null } }>(
    member ? '/api/v1/users/me/profile' : null
  );
  const displayedQuery = query && filtered.dataPath ? filtered.dataPath.slice(prefix.length) : '';
  const data = query ? (filtered.data ?? initial) : initial;
  const changing = displayedQuery !== query;
  const cityId =
    new URLSearchParams(displayedQuery).get('cityId') ||
    profile.data?.data.cityId ||
    cities.find((c) => c.slug === 'kyiv')?.id;
  function mapCity(id: string) {
    const p = new URLSearchParams(query);
    p.delete('cityId');
    p.delete('view');
    if (id === 'all') {
      p.set('view', 'CATALOG');
      for (const key of ['sort', 'latitude', 'longitude']) p.delete(key);
    } else if (id) p.set('cityId', id);
    setQuery(p.toString());
  }
  const all = new URLSearchParams(displayedQuery).get('view') === 'CATALOG';
  return (
    <>
      <FeedFilters query={query} cities={cities} apply={setQuery} />
      {filtered.error ? (
        <Button onClick={filtered.reload}>{filtered.error} Повторити</Button>
      ) : (
        <div aria-busy={filtered.loading} inert={changing}>
          <Results
            key={displayedQuery}
            initial={data}
            cities={cities}
            query={displayedQuery}
            cityId={all ? 'all' : cityId}
            mapCity={mapCity}
            mapVisible={mapVisible}
            setMapVisible={setMapVisible}
          />
        </div>
      )}
    </>
  );
}
function Results({
  initial,
  cities,
  query,
  cityId,
  mapCity,
  mapVisible,
  setMapVisible
}: {
  initial: FeedPage;
  cities: MapCity[];
  query: string;
  cityId?: string;
  mapCity: (id: string) => void;
  mapVisible: boolean;
  setMapVisible: (open: boolean) => void;
}) {
  const [page, setPage] = useState(initial);
  const [source, setSource] = useState(initial);
  if (source !== initial) {
    setSource(initial);
    setPage(initial);
  }
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const [mapOpened, setMapOpened] = useState(mapVisible);
  function switchView(map: boolean) {
    if (map === mapVisible) return;
    if (map) setMapOpened(true);
    setMapVisible(map);
  }
  function more() {
    const cursor = page.pagination.nextCursor;
    if (!cursor || pending) return;
    startTransition(async () => {
      setFailed(false);
      try {
        const next = feedSchema.parse(await api<unknown>(
          '/api/v1/events?limit=6&' + query + '&cursor=' + encodeURIComponent(cursor),
          'GET',
          undefined,
          true,
          AbortSignal.timeout(20_000)
        ));
        setPage((prev) => {
          if (prev.pagination.nextCursor !== cursor) return prev;
          const ids = new Set(prev.data.map((event) => event.id));
          return {
            pagination: next.pagination,
            data: [...prev.data, ...next.data.filter((event) => !ids.has(event.id))]
          };
        });
      } catch {
        setFailed(true);
      }
    });
  }
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="editorial-title mr-auto text-3xl">Усі найближчі події</h2>
        <div className="order-last w-full empty:hidden sm:order-none sm:w-auto">
          <CreateLink />
        </div>
        <div role="group" aria-label="Вигляд каталогу" className="flex shrink-0 rounded-sm border border-control-rule bg-button-tint">
          {['Список', 'Карта'].map((label, index) => (
            <button
              key={label}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={mapVisible === Boolean(index)}
              className="grid size-11 place-items-center aria-pressed:bg-accent aria-pressed:text-paper"
              onClick={() => switchView(Boolean(index))}
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <path
                  d={
                    index
                      ? 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3z M9 2v17 M15 5v17'
                      : 'M3 5h2m3 0h13M3 12h2m3 0h13M3 19h2m3 0h13'
                  }
                />
              </svg>
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-[calc(100svh-4rem)] [overflow-anchor:none]">
        {mapOpened && (
          <div hidden={!mapVisible}>
            <EventMap
              cities={cities}
              query={query}
              cityId={cityId}
              mapCity={mapCity}
              onList={() => switchView(false)}
            />
          </div>
        )}
        <div hidden={mapVisible}>
          {page.data.length > 0 &&
            page.data.every((e) => e.format === 'ONLINE') &&
            cityId !== 'all' &&
            !new URLSearchParams(query).has('format') && (
              <div className="mb-4">
                <p>За цими умовами офлайн-подій у місті немає. Перегляньте онлайн-події.</p>
                <CreateLink empty />
              </div>
            )}
          {page.data.length ? (
            <ul className="grid grid-cols-1 gap-x-8 xl:grid-cols-2">
              {page.data.map((event, index) => (
                <li key={event.id}>
                  <EventCard event={event} eager={index < 2} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid justify-items-start gap-4">
              <p>Найближчих подій поки немає.</p>
              <CreateLink empty />
            </div>
          )}
          {failed && <p role="alert">Не вдалося завантажити наступні події. Спробуйте ще раз.</p>}
          {page.pagination.hasMore && (
            <Button onClick={more} disabled={pending}>
              Завантажити ще
            </Button>
          )}
          {pending && <Loader />}
        </div>
      </div>
    </>
  );
}
