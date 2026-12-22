'use client';
import { usePageLoading } from '@/shared/ui/loader';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import Link from 'next/link';
import { Select } from '@/shared/ui/select';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { loadMarkers, type MapEvent } from '../api/map-markers';
import type { MapCity } from '../api/feed';
import { eventPath } from '../api/event-link';
import { brandIcon } from '@/shared/ui/brand';

const initialRegion = L.latLngBounds([44.3, 22], [52.4, 40.3]);
function cityBounds(city: MapCity) {
  return L.latLngBounds((city.bbox?.coordinates[0] ?? []).map(([lng, lat]) => [lat, lng]));
}
const when = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Kyiv'
});

export default function EventMap({
  cities,
  onList,
  query,
  cityId,
  mapCity
}: {
  cities: MapCity[];
  onList: () => void;
  query: string;
  cityId?: string;
  mapCity: (id: string) => void;
}) {
  const beginLoading = usePageLoading();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const defaultCity =
    cities.find((city) => city.id === cityId) ??
    cities.find((city) => city.slug === 'kyiv') ??
    cities[0];
  const [destination, setDestination] = useState(cityId ?? defaultCity?.id ?? '');
  const [locationHint, setLocationHint] = useState('');
  const navigation = useRef(0);

  function goToCity(city: MapCity) {
    if (city.id !== cityId) mapCity(city.id);
    setDestination(city.id);
    const bounds = cityBounds(city);
    if (bounds.isValid()) mapRef.current?.fitBounds(bounds, { padding: [12, 12], maxZoom: 12 });
    else mapRef.current?.setView([city.latitude, city.longitude], 12);
  }

  function locate() {
    const version = ++navigation.current;
    if (!navigator.geolocation) {
      setLocationHint('Геолокація недоступна. Виберіть місто.');
      return;
    }
    setLocationHint('Визначаємо місто…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (version !== navigation.current || !mapRef.current) return;
        const point = L.latLng(coords.latitude, coords.longitude);
        const match = cities.find((city) => {
          const bounds = cityBounds(city);
          return bounds.isValid() && bounds.contains(point);
        });
        if (match) {
          goToCity(match);
          setLocationHint('');
        } else {
          setLocationHint('Ваше місто поза довідником. Виберіть місто зі списку.');
        }
      },
      () => {
        if (version === navigation.current)
          setLocationHint('Не вдалося визначити місто. Виберіть його зі списку.');
      },
      { timeout: 8000, maximumAge: 300000 }
    );
  }
  const [status, setStatus] = useState('loading');
  const [selection, select] = useState<MapEvent[]>([]);
  const selected = selection[0];
  const selectedMarker = useRef<HTMLElement | null>(null);
  const selectionPanel = useRef<HTMLElement>(null);
  const retry = useRef<() => void>(() => {});

  useEffect(() => {
    if (selection.length) selectionPanel.current?.focus({ preventScroll: true });
  }, [selection]);

  function closeSelection() {
    select([]);
    if (selectedMarker.current?.isConnected) selectedMarker.current.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!container.current) return;
    navigation.current++;
    const map = L.map(container.current, {
      minZoom: 4,
      maxZoom: 18,
      scrollWheelZoom: false,
      maxBounds: initialRegion.pad(0.4)
    }).setView([defaultCity?.latitude ?? 50.4501, defaultCity?.longitude ?? 30.5234], 11);
    if (cityId === 'all') map.fitBounds(initialRegion);
    mapRef.current = map;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19
    }).addTo(map);
    const pins = L.layerGroup().addTo(map);
    let request: AbortController | undefined;
    let finishLoading: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let needsRefresh = false;

    function cancelRequest() {
      request?.abort();
      finishLoading?.();
      finishLoading = undefined;
    }

    async function refresh() {
      cancelRequest();
      if (!container.current?.clientWidth) {
        needsRefresh = true;
        return;
      }
      needsRefresh = false;
      const current = new AbortController();
      request = current;
      const finish = beginLoading();
      finishLoading = finish;
      const timeout = setTimeout(() => {
        if (!current.signal.aborted) {
          current.abort();
          setStatus('error');
          finish();
        }
      }, 20_000);
      const bounds = map.getBounds();
      try {
        const events = await loadMarkers(
          {
            south: Math.max(initialRegion.getSouth(), bounds.getSouth()),
            north: Math.min(initialRegion.getNorth(), bounds.getNorth()),
            west: Math.max(initialRegion.getWest(), bounds.getWest()),
            east: Math.min(initialRegion.getEast(), bounds.getEast())
          },
          current.signal,
          query,
          cityId === 'all' ? undefined : cityId
        );
        if (current.signal.aborted) return;
        const groups = new Map<string, [MapEvent, ...MapEvent[]]>();
        for (const event of events) {
          const key = [event.coordinates.latitude, event.coordinates.longitude].join(',');
          const group = groups.get(key);
          if (group) group.push(event);
          else groups.set(key, [event]);
        }
        pins.clearLayers();
        for (const group of groups.values()) {
          const { latitude, longitude } = group[0].coordinates;
          const point: L.LatLngTuple = [latitude, longitude];
          const title = group.length === 1 ? group[0].title : `Подій у цій точці: ${group.length}`;
          const marker = L.marker(point, {
            title,
            alt: title,
            icon: L.divIcon({
              className: 'event-map-pin',
              html:
                `<img src="${brandIcon}" alt="" width="36" height="36">` +
                (group.length > 1 ? `<span>${group.length}</span>` : ''),
              iconSize: [36, 36],
              iconAnchor: [18, 36]
            })
          }).addTo(pins);
          marker.on('click', () => {
            selectedMarker.current = marker.getElement() ?? null;
            select(group);
          });
          marker.getElement()?.setAttribute('aria-label', title);
        }
        setStatus(events.length ? 'ready' : 'empty');
      } catch {
        if (!current.signal.aborted) setStatus('error');
      } finally {
        clearTimeout(timeout);
        finish();
        if (finishLoading === finish) finishLoading = undefined;
      }
    }
    function moved() {
      cancelRequest();
      clearTimeout(timer);
      select([]);
      setStatus('loading');
      timer = setTimeout(refresh, 180);
    }
    retry.current = () => {
      setStatus('loading');
      void refresh();
    };
    map
      .on('moveend', moved)
      .on('click', () => select([]))
      .on('dragstart', () => {
        navigation.current++;
        setDestination('viewport');
        setLocationHint('');
      });
    const observer = new ResizeObserver(() => {
      if (container.current?.clientWidth) {
        map.invalidateSize({ pan: false });
        if (needsRefresh) moved();
      } else {
        clearTimeout(timer);
        cancelRequest();
        needsRefresh = true;
      }
    });
    observer.observe(container.current);
    void refresh();
    return () => {
      clearTimeout(timer);
      cancelRequest();
      observer.disconnect();
      mapRef.current = null;
      map.off();
      map.remove();
    };
  }, [beginLoading, defaultCity, query, cityId]);
  const locateWithPermission = useEffectEvent(locate);
  // Only use location automatically when the user has already granted permission.
  useEffect(() => {
    const version = navigation.current;
    void navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((permission) => {
        if (
          !cityId &&
          permission.state === 'granted' &&
          version === navigation.current &&
          mapRef.current
        )
          locateWithPermission();
      })
      .catch(() => {});
  }, [cities, cityId]);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border border-b-0 border-rule p-2">
        <Select
          aria-label="Перейти до міста"
          className="min-w-40"
          value={destination}
          onChange={(event) => {
            navigation.current++;
            setLocationHint('');
            const city = cities.find((item) => item.id === event.target.value);
            if (city) goToCity(city);
            else if (!event.target.value) {
              setDestination('');
              mapRef.current?.setView([50.4501, 30.5234], 11);
            } else {
              mapCity('all');
              setDestination('all');
              mapRef.current?.fitBounds(initialRegion, { padding: [10, 10] });
            }
          }}
        >
          {destination === 'viewport' && (
            <option key="viewport" value="viewport" disabled>
              Ділянка карти
            </option>
          )}
          {!defaultCity && (
            <option key="placeholder" value="">
              Київ
            </option>
          )}
          {cities.map((city) => (
            <option key={city.id} value={city.id}>
              {city.name}
            </option>
          ))}
          <option key="all" value="all">
            Уся Україна
          </option>
        </Select>
        <button type="button" className="min-h-11 px-3 text-accent" onClick={locate}>
          ⌖ Моє місто
        </button>
        {locationHint && (
          <span role="status" className="text-sm text-muted">
            {locationHint}
          </span>
        )}
      </div>
      <div className="relative isolate overflow-hidden border border-rule">
        <div
          ref={container}
          role="region"
          aria-label="Карта найближчих подій"
          className="z-0 h-[58svh] min-h-80 max-h-[38rem]"
        />
        {selected && (
          <section
            ref={selectionPanel}
            tabIndex={-1}
            aria-label="Події у вибраному місці"
            onKeyDown={(event) => {
              if (event.key === 'Escape') closeSelection();
            }}
            className="absolute inset-x-2 bottom-6 z-10 max-h-[45%] overflow-auto border border-rule bg-paper p-4 shadow-md sm:inset-x-auto sm:left-4 sm:w-80"
          >
            <div className="flex items-center justify-between gap-2">
              <strong>
                {[selected.cityName, selected.districtName].filter(Boolean).join(', ') ||
                  'Орієнтовне місце'}
              </strong>
              <button
                type="button"
                className="min-h-11 px-3"
                aria-label="Закрити картку"
                onClick={closeSelection}
              >
                ✕
              </button>
            </div>
            {selection.map((event) => (
              <article key={event.id} className="border-t border-rule py-2">
                <time className="text-sm text-muted" dateTime={event.firstStartsAt}>
                  {when.format(new Date(event.firstStartsAt))}
                </time>
                <h3 className="font-semibold">{event.title}</h3>
                <Link
                  className="text-accent underline"
                  href={eventPath(event.slug)}
                  aria-label={'Детальніше: ' + event.title}
                >
                  Детальніше
                </Link>
              </article>
            ))}
          </section>
        )}
      </div>
      <div
        role={status === 'loading' ? undefined : 'status'}
        className="min-h-9 py-2 text-sm text-muted"
      >
        {status === 'ready' && 'Позначки показують приблизне місце — район або місто.'}
        {status === 'empty' && (
          <>
            У цій області поки немає подій із позначеним місцем.{' '}
            <button onClick={onList} className="underline">
              До списку
            </button>
          </>
        )}
        {status === 'error' && (
          <>
            Не вдалося завантажити події.{' '}
            <button onClick={() => retry.current()} className="underline">
              Спробувати ще раз
            </button>
          </>
        )}
      </div>
    </div>
  );
}
