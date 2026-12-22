import type { Repository } from 'typeorm';
import type { TransactionContext } from '../../../../../common/index.js';
import type { EventParticipationRepository } from '../../../application/ports/event-participation.repository.js';
import type { EventParticipation } from '../../../domain/models/event-participation.js';
import { toEntityManager } from '../../../../../common/index.js';
import type { Event, ParticipationStatus } from '../../../domain/index.js';

import { toEvent } from '../event.mapper.js';
import { EventParticipationEntity, EventEntity } from '../../index.js';

import { countApproved, save, syncSchedule } from '../event-write-queries.js';

export class EventParticipationRepositoryAdapter implements EventParticipationRepository {
  constructor(private readonly repository: Repository<EventEntity>) {}

  inTransaction(tx: TransactionContext): EventParticipationRepositoryAdapter {
    return new EventParticipationRepositoryAdapter(toEntityManager(tx).getRepository(EventEntity));
  }

  async findEvent(id: string): Promise<Event | null> {
    const entity = await this.repository.findOneBy({ id });
    return entity ? toEvent(entity) : null;
  }

  async findEventBySlug(slug: string): Promise<Event | null> {
    const entity = await this.repository.findOneBy({ slug });
    return entity ? toEvent(entity) : null;
  }

  findParticipationById(eventId: string, id: string): Promise<EventParticipation | null> {
    return this.repository.manager
      .getRepository(EventParticipationEntity)
      .findOneBy({ eventId, id });
  }

  listParticipations(query: {
    eventId: string;
    status: ParticipationStatus;
    after?: string;
    limit: number;
    excludedUserIds: string[];
  }): Promise<EventParticipation[]> {
    const builder = this.repository.manager
      .getRepository(EventParticipationEntity)
      .createQueryBuilder('p')
      .where('p.event_id = :eventId AND p.status = :status', {
        eventId: query.eventId,
        status: query.status
      })
      .orderBy('p.id', 'ASC')
      .take(query.limit);
    if (query.after) builder.andWhere('p.id > :after', { after: query.after });
    if (query.excludedUserIds.length) {
      builder.andWhere('p.user_id NOT IN (:...excludedUserIds)', {
        excludedUserIds: query.excludedUserIds
      });
    }
    return builder.getMany();
  }

  async lockEvent(id: string): Promise<Event | null> {
    const entity = await this.repository.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' }
    });
    return entity ? toEvent(entity) : null;
  }

  findParticipation(eventId: string, userId: string): Promise<EventParticipation | null> {
    return this.repository.manager
      .getRepository(EventParticipationEntity)
      .findOneBy({ eventId, userId });
  }

  saveParticipation(
    participation: Omit<EventParticipation, 'id'> & { id?: string }
  ): Promise<EventParticipation> {
    const repository = this.repository.manager.getRepository(EventParticipationEntity);
    return repository.save(repository.create(participation));
  }

  hasScheduleConflict(userId: string, eventId: string, start: Date, end: Date): Promise<boolean> {
    return this.repository
      .createQueryBuilder('event')
      .where('event.id <> :eventId', { eventId })
      .andWhere("event.status IN ('PUBLISHED', 'FULL')")
      .andWhere('event.first_starts_at < :end AND event.first_ends_at > :start', { start, end })
      .andWhere(
        `(event.organizer_id = :userId OR EXISTS (
          SELECT 1 FROM event_participations p
          WHERE p.event_id = event.id AND p.user_id = :userId AND p.status = 'APPROVED'
        ))`,
        { userId }
      )
      .getExists();
  }

  countApproved(event: Event): Promise<number> {
    return countApproved(this.repository, event);
  }

  save(event: Event): Promise<Event> {
    return save(this.repository, event);
  }

  syncSchedule(event: Event, previousStart: Date | null): Promise<void> {
    return syncSchedule(this.repository, event, previousStart);
  }
}
