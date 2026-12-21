import { useEffect, useRef, useState } from 'react';
export const sessionExpired = 'lokua:session-expired';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string
  ) {
    super(message);
  }
}
let refreshing: Promise<boolean> | undefined;
export async function api<T = void>(
  path: string,
  method = 'GET',
  body?: unknown,
  renew = true
): Promise<T> {
  const file = body instanceof Blob;
  const options: RequestInit = {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers:
      body === undefined ? undefined : { 'Content-Type': file ? body.type : 'application/json' },
    body: file ? body : body === undefined ? undefined : JSON.stringify(body)
  };
  const response = await fetch(path, options);
  if (response.status === 401 && renew) {
    refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST', cache: 'no-store' })
      .then((r) => r.ok)
      .finally(() => {
        refreshing = undefined;
      });
    if (await refreshing) return api(path, method, body, false);
    if (path !== '/api/v1/auth/me') window.dispatchEvent(new Event(sessionExpired));
  }
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new ApiError(
      response.status,
      typeof result.message === 'string' ? result.message : 'Не вдалося виконати дію.',
      typeof result.code === 'string' ? result.code : undefined
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
export type Envelope<T> = { data: T };
export type Choice = { id: string; name: string };
export function message(error: unknown) {
  if (error instanceof ApiError) {
    if (error.message === 'Upcoming event limit reached')
      return 'Можна мати до 10 майбутніх опублікованих подій.';
    if (error.message === 'Event must start between one hour and six months from now')
      return 'Початок має бути не раніше ніж за годину і не пізніше ніж через шість місяців.';
    if (error.message === 'Address could not be geocoded')
      return 'Адресу не знайдено. Уточніть назву вулиці та номер будинку.';
    if (error.message === 'Minimum registration age is 14')
      return 'Для реєстрації потрібно мати щонайменше 14 років.';
    if (/[а-яіїє]/i.test(error.message)) return error.message;
    if (error.status === 404) return 'Запис недоступний або його видалено.';
    if (error.status === 429) return 'Забагато спроб. Спробуйте пізніше.';
    if (error.status === 401) return 'Перевірте дані для входу або увійдіть повторно.';
    if (error.status === 403) return 'Ця дія недоступна для вашого акаунта.';
    if (error.status === 409) return 'Дані змінилися. Оновіть сторінку та перевірте статус.';
    if (error.status < 500) return 'Перевірте введені дані та спробуйте ще раз.';
  }
  if (error instanceof Error && error.name === 'NotAllowedError')
    return 'Вхід із ключем доступу скасовано або ключ недоступний.';
  return 'Не вдалося виконати дію. Спробуйте ще раз.';
}
export function useResource<T>(path: string | null) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{ key: string; data?: T; error?: string }>();
  const key = path + '#' + revision;
  useEffect(() => {
    if (!path) return;
    let active = true;
    api<T>(path)
      .then((data) => {
        if (active) setResponse({ key, data });
      })
      .catch((e) => {
        if (active) setResponse({ key, error: message(e) });
      });
    return () => {
      active = false;
    };
  }, [key, path]);
  return { ...(response?.key === key ? response : {}), reload: () => setRevision((v) => v + 1) };
}
export function useAction(onError?: (text: string) => void) {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError('');
    try {
      await work();
    } catch (e) {
      const text = message(e);
      setError(text);
      onError?.(text);
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  return { run, pending, error };
}
export async function upload(file: File, scope: 'PROFILE' | 'EVENT') {
  if (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new ApiError(400, 'Оберіть JPG, PNG або WebP до 5 МБ.');
  return (await api<Envelope<{ url: string }>>('/api/v1/media/images?scope=' + scope, 'POST', file))
    .data.url;
}
