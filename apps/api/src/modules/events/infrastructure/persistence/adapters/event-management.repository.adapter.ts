import type { Repository } from 'typeorm';
import type { EventLocationSnapshot } from '../../../application/ports/event.repository.js';
import type { TransactionContext } from '../../../../../common/index.js';
import { obfuscateCoordinates } from '../../../../geolocation/index.js';
import type { Location } from '../../../../geolocation/index.js';
import type { EventManagementRepository } from '../../../application/ports/event-management.repository.js';
import { toEntityManager } from '../../../../../common/index.js';
import type { Event } from '../../../domain/models/event.js';
import type { EventRepository } from '../../../application/ports/event.repository.js';
import type { CreateEventData } from '../../../application/types/create-event-data.js';
import { areaPoint, foreignPrivateLocation, snapshotDistrict } from '../event-location-query.js';
import { toEvent } from '../event.mapper.js';
import { EventParticipationEntity } from '../entities/event-participation.entity.js';
import { EventLocationSnapshotEntity } from '../entities/event-location-snapshot.entity.js';
import { EventTagEntity } from '../entities/event-tag.entity.js';
import { TagEntity } from '../entities/tag.entity.js';
import { EventEntity } from '../entities/event.entity.js';
import { countApproved, save, syncSchedule } from '../event-write-queries.js';

export class EventManagementRepositoryAdapter
  implements EventManagementRepository, Pick<EventRepository, 'create'>
{
  constructor(private readonly repository: Repository<EventEntity>) {}

  async create(organizerId: string, data: CreateEventData): Promise<Event> {
    const entity = this.repository.create({
      organizerId,
      title: data.title,
      categoryId: data.categoryId,
      description: data.description,
      coverUrl: data.coverUrl ?? null,
      mediaUrls: data.mediaUrls ?? [],
      format: data.format,
      primaryLocationId: data.primaryLocationId ?? null,
      onlineUrl: data.onlineUrl ?? null,
      hideExactAddress: data.hideExactAddress ?? false,
      capacityLimit: data.capacityLimit ?? null,
      participationMode: data.participationMode,
      ageRestriction: data.ageRestriction,
      isFree: data.isFree,
      priceText: data.isFree ? null : (data.priceText ?? null),
      itemsToBring: data.itemsToBring ?? null,
      status: 'DRAFT',
      cancellationReason: null,
      isHiddenByAdmin: false,
      firstStartsAt: data.firstStartsAt ?? null,
      firstEndsAt: data.firstEndsAt ?? null,
      timezone: data.timezone ?? 'Europe/Kyiv',
      publishedAt: null
    });

    const savedEntity = await this.repository.save(entity);

    return toEvent(savedEntity);
  }

  inTransaction(tx: TransactionContext): EventManagementRepositoryAdapter {
    return new EventManagementRepositoryAdapter(toEntityManager(tx).getRepository(EventEntity));
  }

  async lockOrganizer(id: string): Promise<void> {
    await this.repository.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
      'events-organizer',
      id
    ]);
  }

  async lockUpcoming(organizerId: string, now: Date): Promise<Event[]> {
    const rows = await this.repository
      .createQueryBuilder('event')
      .where('event.organizerId = :organizerId', { organizerId })
      .andWhere("event.status IN ('PUBLISHED', 'FULL')")
      .andWhere('event.firstStartsAt > :now', { now })
      .orderBy('event.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    return rows.map((row) => toEvent(row));
  }

  async findOwned(id: string, organizerId: string, lock = false): Promise<Event | null> {
    const entity = await this.repository.findOne({
      where: { id, organizerId },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {})
    });
    return entity ? toEvent(entity) : null;
  }

  async listNotificationRecipients(event: Event, includePending: boolean): Promise<string[]> {
    const statuses = includePending ? ['APPROVED', 'PENDING'] : ['APPROVED'];
    const participants = await this.repository.manager
      .getRepository(EventParticipationEntity)
      .createQueryBuilder('participation')
      .select('participation.userId', 'user_id')
      .where('participation.eventId = :eventId AND participation.userId <> :organizerId', {
        eventId: event.id,
        organizerId: event.organizerId
      })
      .andWhere('participation.status IN (:...statuses)', { statuses })
      .getRawMany<{ user_id: string }>();
    return participants.map((participant) => participant.user_id);
  }

  async hasForeignPrivateLocation(locationId: string, organizerId: string): Promise<boolean> {
    const [result] = await this.repository.query<{ restricted: boolean }[]>(
      `SELECT (${foreignPrivateLocation('$1', '$2')}) AS restricted`,
      [locationId, organizerId]
    );
    return result.restricted;
  }

  countUpcoming(organizerId: string, now: Date): Promise<number> {
    return this.repository
      .createQueryBuilder('event')
      .where('event.organizerId = :organizerId', { organizerId })
      .andWhere("event.status IN ('PUBLISHED', 'FULL')")
      .andWhere('event.firstStartsAt > :now', { now })
      .getCount();
  }

  countApproved(event: Event): Promise<number> {
    return countApproved(this.repository, event);
  }

  hasParticipantHistory(event: Event): Promise<boolean> {
    if (event.hasApprovedParticipants) return Promise.resolve(true);

    return this.repository.manager
      .getRepository(EventParticipationEntity)
      .createQueryBuilder('p')
      .where('p.eventId = :id AND p.userId <> :organizerId', {
        id: event.id,
        organizerId: event.organizerId
      })
      .andWhere("p.status IN ('APPROVED', 'REMOVED_BY_ORGANIZER')")
      .getExists();
  }

  hasPendingApplications(eventId: string): Promise<boolean> {
    return this.repository.manager.getRepository(EventParticipationEntity).existsBy({
      eventId,
      status: 'PENDING'
    });
  }

  save(event: Event): Promise<Event> {
    return save(this.repository, event);
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete(id);
  }

  async readTags(id: string): Promise<string[]> {
    const tags = await this.repository.manager
      .getRepository(TagEntity)
      .createQueryBuilder('tag')
      .innerJoin(EventTagEntity, 'link', 'link.tagId = tag.id')
      .where('link.eventId = :id', { id })
      .orderBy('tag.name', 'ASC')
      .getMany();
    return tags.map((tag) => tag.name);
  }

  async replaceTags(id: string, tags: string[]): Promise<void> {
    const links = this.repository.manager.getRepository(EventTagEntity);
    await links.delete({ eventId: id });
    if (!tags.length) return;

    const catalog = this.repository.manager.getRepository(TagEntity);
    const names = [...tags].sort();
    await catalog
      .createQueryBuilder()
      .insert()
      .values(names.map((name) => ({ name })))
      .orIgnore()
      .execute();
    const entries = await catalog
      .createQueryBuilder('tag')
      .where('tag.name IN (:...names)', { names })
      .getMany();
    await links.insert(entries.map((tag) => ({ eventId: id, tagId: tag.id })));
  }

  syncSchedule(event: Event, previousStart: Date | null): Promise<void> {
    return syncSchedule(this.repository, event, previousStart);
  }

  async replaceSnapshot(id: string, location: Location | null): Promise<void> {
    const snapshots = this.repository.manager.getRepository(EventLocationSnapshotEntity);
    if (!location) {
      await snapshots.delete({ eventId: id });
      return;
    }

    const existing = await snapshots.findOneBy({ eventId: id });
    const exact = location.exactCoordinates;
    const coordinates = {
      latitude: Number(exact.latitude.toFixed(6)),
      longitude: Number(exact.longitude.toFixed(6))
    };
    await snapshots.save(
      snapshots.create({
        ...existing,
        eventId: id,
        locationId: location.id,
        cityId: location.cityId,
        districtId: location.districtId,
        countryCode: location.countryCode,
        name: location.name,
        address: location.address,
        coordinates,
        publicCoordinates: obfuscateCoordinates(exact),
        snapshotAt: new Date()
      })
    );
  }

  async findLocationSnapshot(
    eventId: string,
    locationId: string
  ): Promise<EventLocationSnapshot | null> {
    const { entities, raw } = await this.repository.manager
      .getRepository(EventLocationSnapshotEntity)
      .createQueryBuilder('snapshot')
      .innerJoin('cities', 'city', 'city.id = snapshot.city_id')
      .leftJoin('districts', 'district', snapshotDistrict)
      .where('snapshot.event_id = :eventId AND snapshot.location_id = :locationId', {
        eventId,
        locationId
      })
      .addSelect('district.id', 'area_id')
      .addSelect('district.name', 'area_name')
      .addSelect(`ST_Y(${areaPoint})`, 'area_latitude')
      .addSelect(`ST_X(${areaPoint})`, 'area_longitude')
      .getRawAndEntities<{
        area_id: string | null;
        area_name: string | null;
        area_latitude: number;
        area_longitude: number;
      }>();
    const [snapshot] = entities;
    if (!snapshot) return null;
    const [area] = raw;
    return {
      ...snapshot,
      districtId: area.area_id,
      districtName: area.area_name,
      publicCoordinates: { latitude: area.area_latitude, longitude: area.area_longitude }
    };
  }
}
