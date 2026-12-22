import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from './request';
import { usePageLoading } from '@/shared/ui/loader';
import type { ZodType } from 'zod';
export { api, ApiError, sessionExpired } from './request';
export type Envelope<T> = { data: T };
export type Choice = { id: string; name: string };
export function message(error: unknown) {
  if (error instanceof ApiError) {
    if (error.message === 'The organizer can pin at most three reviews')
      return 'Уже закріплено три відгуки. Спершу відкріпіть один у профілі організатора.';
    if (error.message === 'Comment posting limit exceeded')
      return 'Можна надіслати до 20 коментарів за годину. Спробуйте пізніше.';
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
type ResourceState<T> = {
  response?: { key: string; error?: string };
  cache: Map<string, T>;
  last?: { path: string; data: T };
};

export function useResource<T>(
  path: string | null,
  { keepPreviousData = false, schema }: { keepPreviousData?: boolean; schema?: ZodType<T> } = {}
) {
  const begin = usePageLoading();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<ResourceState<T>>(() => ({ cache: new Map() }));
  const key = path + '#' + revision;
  if (path === null && (state.response || state.cache.size)) {
    setState({ cache: new Map() });
  }
  useEffect(() => {
    if (!path) return;
    const requestedPath = path;
    let active = true;
    const controller = new AbortController();
    const finish = begin();
    function fail(error: unknown) {
      if (!active) return;
      setState((previous) => {
        const cache = new Map(previous.cache);
        cache.delete(requestedPath);
        return {
          response: { key, error: message(error) },
          cache,
          last: previous.last?.path === requestedPath ? undefined : previous.last
        };
      });
    }
    const timeout = window.setTimeout(() => {
      fail(new ApiError(408, 'Час очікування відповіді минув. Спробуйте ще раз.'));
      active = false;
      controller.abort();
      finish();
    }, 20_000);
    api<T>(path, 'GET', undefined, true, controller.signal)
      .then((response) => {
        if (!active) return;
        const data = schema ? schema.parse(response) : response;
        setState((previous) => {
          const cache = keepPreviousData ? new Map(previous.cache) : new Map<string, T>();
          cache.delete(path);
          cache.set(path, data);
          if (cache.size > 16) cache.delete(cache.keys().next().value!);
          return { response: { key }, cache, last: { path, data } };
        });
      })
      .catch(fail)
      .finally(() => {
        window.clearTimeout(timeout);
        finish();
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
      finish();
    };
  }, [begin, key, path, keepPreviousData, schema]);
  const error = state.response?.key === key ? state.response.error : undefined;
  const current =
    path && state.cache.has(path) ? { path, data: state.cache.get(path)! } : undefined;
  const displayed = current ?? (path && keepPreviousData && !error ? state.last : undefined);
  return {
    data: displayed?.data,
    dataPath: displayed?.path,
    error,
    loading: path !== null && state.response?.key !== key,
    reload: () => setRevision((v) => v + 1)
  };
}
export function useAction(onError?: (text: string) => void) {
  const begin = usePageLoading();
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    const finish = begin();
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
      finish();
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
