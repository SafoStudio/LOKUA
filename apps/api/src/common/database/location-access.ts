// Drafts may refer to an existing catalog venue but cannot reserve it.
// Published references remain protected after cancellation or completion.
const protectedEvent = "event.format = 'OFFLINE' AND event.status <> 'DRAFT'";

function referencedByEvent(location: string, condition: string) {
  return `(EXISTS (
    SELECT 1 FROM events event
    WHERE event.primary_location_id = ${location} AND ${protectedEvent} AND ${condition}
  ) OR EXISTS (
    SELECT 1 FROM event_location_snapshot snapshot
    JOIN events event ON event.id = snapshot.event_id
    WHERE snapshot.location_id = ${location} AND ${protectedEvent} AND ${condition}
  ))`;
}

export const discoverableLocation = `NOT loc.is_private AND NOT ${referencedByEvent('loc.id', 'TRUE')}`;

export const foreignPrivateLocation = `EXISTS (
  SELECT 1 FROM locations
  WHERE id = $1 AND is_private AND created_by IS DISTINCT FROM $2
) OR ${referencedByEvent('$1', 'event.hide_exact_address AND event.organizer_id <> $2')}`;
