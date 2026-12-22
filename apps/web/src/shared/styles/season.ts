export const seasons = ['winter', 'spring', 'summer', 'autumn'] as const;
export type Season = (typeof seasons)[number];
export type SeasonPreference = 'auto' | Season;
export const seasonPreferenceCookie = 'lokua-season';

export function parseSeasonPreference(value: string | null | undefined): SeasonPreference {
  return seasons.find((season) => season === value) ?? 'auto';
}

export function seasonFor(date: Date): Season {
  return seasons[Math.floor(((date.getMonth() + 1) % 12) / 3)] ?? 'winter';
}

export function resolveSeason(preference: SeasonPreference, date: Date): Season {
  return preference === 'auto' ? seasonFor(date) : preference;
}

export function watchSeason(update: (season: Season) => void, now = () => new Date()) {
  let timer: ReturnType<typeof setTimeout>;
  function sync() {
    clearTimeout(timer);
    const current = now();
    update(seasonFor(current));
    const midnight = new Date(current);
    midnight.setHours(24, 0, 0, 0);
    timer = setTimeout(sync, midnight.getTime() - current.getTime());
  }
  sync();
  document.addEventListener('visibilitychange', sync);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', sync);
  };
}
