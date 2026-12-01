import type { AgeRestriction } from '../../../../common/index.js';
import type { EventFormat } from '../../domain/types/event-format.js';
import type { ParticipationMode } from '../../domain/types/participation-mode.js';

export interface CreateEventData {
  title: string;
  tags?: string[];
  categoryId: string;
  description: string;

  coverUrl?: string | null;
  mediaUrls?: string[];

  format: EventFormat;
  primaryLocationId?: string | null;
  onlineUrl?: string | null;
  hideExactAddress?: boolean;

  capacityLimit?: number | null;
  participationMode: ParticipationMode;
  ageRestriction: AgeRestriction;

  isFree: boolean;
  priceText?: string | null;

  itemsToBring?: string | null;

  firstStartsAt?: Date | null;
  firstEndsAt?: Date | null;
  timezone?: string;
}
