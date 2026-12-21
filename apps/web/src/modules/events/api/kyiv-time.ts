import { ApiError } from '@/shared/api/member';
export const zone = 'Europe/Kyiv';
export function kyivTime(value: string | null | undefined) {
  if (!value) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  })
    .format(new Date(value))
    .replace(' ', 'T');
}
export function instant(local: string) {
  if (!local) return null;
  const wall = Date.parse(local + 'Z');
  for (const hours of [2, 3]) {
    const date = new Date(wall - hours * 3600000).toISOString();
    if (kyivTime(date) === local) return date;
  }
  throw new ApiError(400, 'Цього часу немає через переведення годинника.');
}
