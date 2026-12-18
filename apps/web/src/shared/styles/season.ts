export function seasonFor(date: Date) {
  const seasons = ['winter', 'spring', 'summer', 'autumn'] as const;
  return seasons[Math.floor(((date.getMonth() + 1) % 12) / 3)];
}

export function watchSeason(
  update: (season: ReturnType<typeof seasonFor>) => void,
  now = () => new Date()
) {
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
