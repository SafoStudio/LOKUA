export const eventReferencePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const eventUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isEventReference(value: string) {
  return value.length <= 160 && (eventReferencePattern.test(value) || eventUuidPattern.test(value));
}

export function eventPath(reference: string) {
  return '/events/' + encodeURIComponent(reference);
}
