import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from './request';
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
