export function calculateAge(
  birthDate: Date | string | null,
  now: Date = new Date()
): number | null {
  if (!birthDate) return null;

  const birth = typeof birthDate === 'string' ? new Date(birthDate) : birthDate;
  if (!(birth instanceof Date) || Number.isNaN(birth.getTime())) return null;

  const kyivDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
    .formatToParts(now)
    .reduce<Record<string, number>>((parts, part) => {
      if (part.type !== 'literal') parts[part.type] = Number(part.value);
      return parts;
    }, {});

  let age = kyivDate.year - birth.getUTCFullYear();
  const monthDiff = kyivDate.month - (birth.getUTCMonth() + 1);

  if (monthDiff < 0 || (monthDiff === 0 && kyivDate.day < birth.getUTCDate())) {
    age--;
  }

  return age;
}
