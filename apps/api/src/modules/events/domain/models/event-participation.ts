import type { ParticipationStatus, ParticipationMode } from '../index.js';

export interface EventParticipation {
  id: string;
  eventId: string;
  userId: string;
  status: ParticipationStatus;
  entryMode?: ParticipationMode | null;
  statusUpdatedAt: Date;
  applicationMessage?: string | null;
  removalReason?: string | null;
}
