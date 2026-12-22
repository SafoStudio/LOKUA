'use client';
import { useState, useEffect } from 'react';
import { api, useAction, useResource, ApiError, type Envelope } from '@/shared/api/member';
import { endpoints } from '@/shared/api/backend/endpoints';
import type { MapCity } from '../api/feed';
import { Button } from '@/shared/ui/controls';
import { Disclosure } from '@/shared/ui/disclosure';

type Coordinates = { latitude: number; longitude: number };
export type Place = {
  formattedAddress: string;
  coordinates: Coordinates;
  provider: string;
  providerPlaceId?: string | null;
};
type Venue = { id: string; name: string; cityId: string; address: string };
export function locate(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new ApiError(400, 'Геолокація недоступна в цьому браузері.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      () =>
        reject(new ApiError(400, 'Не вдалося визначити місце. Перевірте дозвіл на геолокацію.')),
      { timeout: 10000, maximumAge: 60000 }
    );
  });
}
export function VenuePicker({
  city,
  address,
  choose,
  reverse
}: {
  city: MapCity;
  address: string;
  choose: (v: Venue) => void;
  reverse: (p: Place) => void;
}) {
  const [rows, setRows] = useState<Pick<Venue, 'id' | 'name'>[]>();
  const action = useAction();
  const geo = endpoints.geolocation;
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(address.trim()), 350);
    return () => clearTimeout(timer);
  }, [address]);
  const matches = useResource<Envelope<Venue[]>>(
    query.length >= 3 && query === address.trim()
      ? geo.geoLocationsSuggestions +
          '?' +
          new URLSearchParams({ q: query.slice(0, 200), cityId: city.id })
      : null
  );
  function select(id: string) {
    return action.run(async () => {
      choose(
        (
          await api<Envelope<Venue>>(
            geo.geoLocationsById.replace('{id}', encodeURIComponent(id)) + '?precision=EXACT'
          )
        ).data
      );
    });
  }
  const points = city.bbox?.coordinates[0] ?? [];
  async function browse(near: boolean) {
    let path: string;
    if (near) {
      const coords = await locate();
      path =
        geo.geoLocationsNearby +
        '?latitude=' +
        coords.latitude +
        '&longitude=' +
        coords.longitude +
        '&radiusMeters=3000';
    } else {
      const lat = points.map((p) => p[1]),
        lng = points.map((p) => p[0]);
      path =
        geo.geoLocationsBbox +
        '?minLat=' +
        Math.min(...lat) +
        '&maxLat=' +
        Math.max(...lat) +
        '&minLng=' +
        Math.min(...lng) +
        '&maxLng=' +
        Math.max(...lng);
    }
    const venues = near
      ? (await api<Envelope<{ location: Venue }[]>>(path)).data.map((row) => row.location)
      : (await api<Envelope<Venue[]>>(path)).data;
    setRows(venues.filter((v) => v.cityId === city.id));
  }
  return (
    <>
      {matches.error && (
        <Button onClick={matches.reload}>{matches.error} Повторити пошук адреси</Button>
      )}
      {matches.data?.data.length ? (
        <ul aria-label="Підказки адрес">
          {matches.data.data.map((v) => (
            <li key={v.id}>
              <Button disabled={action.pending} onClick={() => select(v.id)}>
                {v.name}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Disclosure triggerClassName="text-link" title="Обрати місце з довідника або за геолокацією">
        <div className="form-stack py-3">
          <div className="flex flex-wrap gap-2">
            {points.length > 0 && (
              <Button disabled={action.pending} onClick={() => action.run(() => browse(false))}>
                Місця у місті
              </Button>
            )}
            <Button disabled={action.pending} onClick={() => action.run(() => browse(true))}>
              Місця поруч зі мною
            </Button>
            <Button
              disabled={action.pending}
              onClick={() =>
                action.run(async () => {
                  const coords = await locate();
                  reverse((await api<Envelope<Place>>(geo.geoReverseGeocode, 'POST', coords)).data);
                })
              }
            >
              Визначити мою адресу
            </Button>
          </div>
          {rows &&
            (rows.length ? (
              rows.map((v) => (
                <Button key={v.id} disabled={action.pending} onClick={() => select(v.id)}>
                  {v.name}
                </Button>
              ))
            ) : (
              <p>У цьому районі немає місць із довідника.</p>
            ))}
          {action.error && <p role="alert">{action.error}</p>}
        </div>
      </Disclosure>
    </>
  );
}
