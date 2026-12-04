import type { AccessService, AuthUser } from '../../users/index.js';
import type { Event } from '../domain/index.js';

interface EventViewer {
  user: AuthUser | null;
  access: Pick<AccessService, 'canAccessAdmin' | 'canViewEvent'>;
  blockerIds: readonly string[];
  now: Date;
}

// Status-specific access (drafts, cancellation, discussion archives) belongs to each scenario.
export function canViewEventContent(
  event: Pick<Event, 'organizerId' | 'isHiddenByAdmin' | 'ageRestriction'>,
  { user, access, blockerIds, now }: EventViewer
): boolean {
  if (user && access.canAccessAdmin(user, 'ADMIN')) return true;
  return (
    !event.isHiddenByAdmin &&
    (user?.id === event.organizerId ||
      (!blockerIds.includes(event.organizerId) &&
        access.canViewEvent(user, event.ageRestriction, now)))
  );
}
