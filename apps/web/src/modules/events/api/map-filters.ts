const supported = [
  'categoryId',
  'from',
  'to',
  'period',
  'freeOnly',
  'participationMode',
  'availableOnly',
  'search',
  'format',
  'byInterests'
];

export function mapFilters(query: string, cityId?: string) {
  const feed = new URLSearchParams(query);
  const filters = new URLSearchParams();
  for (const key of supported) {
    const value = feed.get(key);
    if (value !== null) filters.set(key, value);
  }
  if (cityId) filters.set('cityId', cityId);
  return filters;
}
