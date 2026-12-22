export const eventReferencePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const eventUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isEventReference(value: string) {
  return value.length <= 160 && (eventReferencePattern.test(value) || eventUuidPattern.test(value));
}

export function eventPath(reference: string) {
  return '/events/' + encodeURIComponent(reference);
}

export function eventReturnReference(value: string | null): string | null {
  if (typeof value !== 'string') return null;
  const match = /^\/events\/([a-zA-Z0-9-]+)(?:#participation)?$/.exec(value);
  const reference = match?.[1];
  if (!match || !reference || match[0] !== value) return null;
  return isEventReference(reference) && !['new', 'map', 'me'].includes(reference)
    ? reference
    : null;
}
