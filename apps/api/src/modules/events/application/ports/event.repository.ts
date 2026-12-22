import type { Coordinates, AgeRestriction } from '../../../../common/index.js';
import type { Event } from '../../domain/index.js';

import type { GetEventsQuery } from '../index.js';

export interface FindPublishedEventsQuery extends GetEventsQuery {
  cityId?: string;
  timezone: string;
  now: Date;
  blockedOrganizerIds: string[];
  ageRestrictions: AgeRestriction[];
  interestIds?: string[];
}

export interface FeedEvent extends Event {
  hasAvailablePlaces: boolean;
  distanceMeters?: number;
  mapCoordinates?: Coordinates;
  cityName?: string;
  districtName?: string | null;
}

export interface FindPublishedEventsResult {
  items: FeedEvent[];
  nextCursor: string | null;
}

export interface EventLocationSnapshot {
  cityId: string;
  districtId: string | null;
  districtName: string | null;
  countryCode: string;
  name: string;
  address: string;
  coordinates: Coordinates;
  publicCoordinates: Coordinates;
}

export interface EventFeedRepository {
  findPublished(query: FindPublishedEventsQuery): Promise<FindPublishedEventsResult>;
}

export interface OrganizerHistoryReader {
  findOrganizerHistory(query: {
    organizerId: string;
    ageRestrictions?: AgeRestriction[];
    limit: number;
    cursor?: string;
  }): Promise<{ items: Event[]; nextCursor: string | null }>;
}
