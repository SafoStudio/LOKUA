import type { AgeRestriction } from '../../../../common/index.js';
import type { Event } from '../../domain/models/event.js';
import type { ParticipationStatus } from '../../domain/types/participation-status.js';

export const myEventTabs = ['GOING', 'APPLICATIONS', 'ORGANIZING', 'DRAFTS', 'PAST'] as const;

export interface MyEventsQuery {
  tab: (typeof myEventTabs)[number];
  limit: number;
  cursor?: string;
}

export interface MyEventItem {
  event: Event;
  isOrganizer: boolean;
  participationStatus: ParticipationStatus | null;
  participationStatusUpdatedAt: Date | null;
}

export interface MyEventsRepository {
  findMyEvents(
    query: MyEventsQuery & {
      userId: string;
      now: Date;
      blockedOrganizerIds: string[];
      ageRestrictions: AgeRestriction[];
      includeHidden: boolean;
    }
  ): Promise<{ items: MyEventItem[]; nextCursor: string | null }>;
}
