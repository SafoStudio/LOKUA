import type { Repository } from 'typeorm';
import type { Event } from '../../domain/models/event.js';
import type { EventStatus } from '../../domain/types/event-status.js';
import type { OccurrenceStatus } from '../../domain/types/occurrence-status.js';
import type { EventEntity } from './entities/event.entity.js';
import { EventParticipationEntity } from './entities/event-participation.entity.js';
import { EventOccurrenceEntity } from './entities/event-occurrence.entity.js';
import { toEvent } from './event.mapper.js';

const statusByEventStatus: Record<EventStatus, OccurrenceStatus> = {
  DRAFT: 'SCHEDULED',
  PUBLISHED: 'SCHEDULED',
  FULL: 'FULL',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED'
};

export function countApproved(repository: Repository<EventEntity>, event: Event): Promise<number> {
  return repository.manager
    .getRepository(EventParticipationEntity)
    .createQueryBuilder('p')
    .where('p.eventId = :id AND p.userId <> :organizerId', {
      id: event.id,
      organizerId: event.organizerId
    })
    .andWhere("p.status = 'APPROVED'")
    .getCount();
}

export async function save(repository: Repository<EventEntity>, event: Event): Promise<Event> {
  const entity = repository.create(event);
  return toEvent(await repository.save(entity));
}

export async function syncSchedule(
  repository: Repository<EventEntity>,
  event: Event,
  previousStart: Date | null
): Promise<void> {
  if (!event.firstStartsAt || !event.firstEndsAt) return;

  const occurrences = repository.manager.getRepository(EventOccurrenceEntity);
  const existing = await occurrences.findOne({
    where: { eventId: event.id, startsAt: previousStart ?? event.firstStartsAt }
  });
  await occurrences.save(
    occurrences.create({
      ...existing,
      eventId: event.id,
      locationId: event.primaryLocationId,
      startsAt: event.firstStartsAt,
      endsAt: event.firstEndsAt,
      timezone: event.timezone,
      status: statusByEventStatus[event.status]
    })
  );
}
