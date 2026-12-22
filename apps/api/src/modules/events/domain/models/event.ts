import type { AgeRestriction } from '../../../../common/index.js';
import type { EventFormat, EventStatus, ParticipationMode } from '../index.js';

export interface Event {
  id: string;
  organizerId: string;

  title: string;
  slug: string;
  tags?: string[];
  categoryId: string;
  description: string;

  coverUrl: string | null;
  mediaUrls: string[];

  format: EventFormat;
  primaryLocationId: string | null;
  onlineUrl: string | null;
  hideExactAddress: boolean;

  capacityLimit: number | null;
  hasApprovedParticipants: boolean;
  participationMode: ParticipationMode;
  ageRestriction: AgeRestriction;

  isFree: boolean;
  priceText: string | null;
  itemsToBring: string | null;

  status: EventStatus;
  cancellationReason: string | null;
  isHiddenByAdmin: boolean;

  firstStartsAt: Date | null;
  firstEndsAt: Date | null;
  timezone: string;

  publishedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}
