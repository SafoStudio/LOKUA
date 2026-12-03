import { EVENT_LIMITS } from '../../domain/event-limits.js';
import { eventStatusForCapacity } from '../../domain/rules/event-participation.rules.js';
import { findCurrentAccountForUpdate } from '../../../users/index.js';
import { AppError } from '../../../../common/index.js';
import type { TransactionContext, UnitOfWork } from '../../../../common/index.js';
import type { CategoryProvider } from '../../../dictionaries/index.js';
import type { LocationProvider } from '../../../geolocation/index.js';
import type { ImageOwnership } from '../../../storage/index.js';
import type { AccessService, AuthUser, AuthUserProvider } from '../../../users/index.js';
import type { Event } from '../../domain/models/event.js';
import { validateCreateEvent } from '../../domain/rules/create-event.rules.js';
import {
  isCompletedEvent,
  isEditableEvent,
  isRestrictedEventEdit,
  validateEventTags,
  validateEventTimezone,
  validatePublicationDates
} from '../../domain/rules/event-lifecycle.rules.js';
import type { EventManagementRepository } from '../ports/event-management.repository.js';
import type { CreateEventData } from '../types/create-event-data.js';
import type { NotificationPublisher } from '../../../notifications/index.js';
import { publishEventNotification } from '../publish-event-notification.js';
import type { TextModeration } from '../../../moderation/index.js';
import { eventModerationFields } from '../event-moderation.js';

export class EventManagementService {
  constructor(
    private readonly events: EventManagementRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly access: AccessService,
    private readonly users: AuthUserProvider,
    private readonly categories: CategoryProvider,
    private readonly locations: LocationProvider,
    private readonly clock: () => Date,
    private readonly notifications?: NotificationPublisher,
    private readonly images?: ImageOwnership,
    private readonly textModeration?: TextModeration
  ) {}

  async getDraft(user: AuthUser, id: string): Promise<Event | null> {
    const event = await this.events.findOwned(id, user.id);
    if (event?.status !== 'DRAFT') return null;
    return { ...event, tags: await this.events.readTags(id) };
  }

  async create(user: AuthUser, data: CreateEventData): Promise<Event> {
    this.assertNewImages(user.id, data);
    await this.textModeration?.assertAllowed(user.id, eventModerationFields(data));
    return this.unitOfWork.run(async (tx) => {
      const events = this.events.inTransaction(tx);
      const account = await this.lockActiveOrganizer(events, user, tx);
      const { tags } = await this.validate(account, data, tx);
      await this.ensureLocationAvailable(events, user.id, data.primaryLocationId);
      const event = await events.create(user.id, data);
      await events.replaceTags(event.id, tags);
      return { ...event, tags };
    });
  }

  async update(user: AuthUser, id: string, patch: Partial<CreateEventData>): Promise<Event> {
    const checked = await this.checkText(user, id, patch);
    return this.change(user, id, async (events, event, now, tx, account) => {
      if (!isEditableEvent(event) || isCompletedEvent(event, now)) {
        throw new AppError('Event cannot be edited in its current status', 409);
      }

      const next = { ...event, ...patch };
      this.assertNewImages(user.id, patch, event);
      const published = event.status !== 'DRAFT';
      if (patch.isFree && patch.priceText === undefined) next.priceText = null;
      if (checked !== undefined) {
        this.assertChecked(
          checked,
          eventModerationFields({ ...next, tags: patch.tags ?? (await events.readTags(id)) })
        );
      }
      const { location, tags } = await this.validate(
        account,
        { ...next, mediaUrls: patch.mediaUrls },
        tx,
        event.categoryId
      );
      if (next.primaryLocationId !== event.primaryLocationId) {
        await this.ensureLocationAvailable(events, user.id, next.primaryLocationId);
      }

      if (published) {
        const startsChanged = next.firstStartsAt?.getTime() !== event.firstStartsAt?.getTime();
        if (startsChanged) {
          if (event.firstStartsAt && event.firstStartsAt <= now) {
            throw new AppError('A started event cannot be rescheduled', 409);
          }
          validatePublicationDates(next, now);
        }
        if (!next.firstStartsAt || !next.firstEndsAt || next.firstEndsAt <= now) {
          throw new AppError('A published event requires a schedule ending in the future', 422);
        }

        if (isRestrictedEventEdit(event, next) && (await events.hasParticipantHistory(event))) {
          throw new AppError(
            'Event format or age restriction cannot change after participation',
            409
          );
        }

        const approved = await events.countApproved(event);
        if (next.capacityLimit !== null && next.capacityLimit < approved) {
          throw new AppError('Capacity cannot be below the approved participant count', 409);
        }
        if (next.firstStartsAt > now) {
          next.status = eventStatusForCapacity(next.capacityLimit, approved);
        }
      }

      const saved = await events.save(next);
      if (published) {
        await events.syncSchedule(saved, event.firstStartsAt);
        if (event.primaryLocationId !== next.primaryLocationId || event.format !== next.format) {
          await events.replaceSnapshot(id, location);
        }
        if (
          this.notifications &&
          (event.firstStartsAt?.getTime() !== saved.firstStartsAt?.getTime() ||
            event.firstEndsAt?.getTime() !== saved.firstEndsAt?.getTime() ||
            event.primaryLocationId !== saved.primaryLocationId ||
            event.onlineUrl !== saved.onlineUrl)
        ) {
          await publishEventNotification(
            this.notifications,
            tx,
            saved,
            'EVENT_CHANGED',
            await events.listNotificationRecipients(saved, false)
          );
        }
      }
      if (patch.tags !== undefined) {
        await events.replaceTags(id, tags);
      }
      return { ...saved, tags: await events.readTags(id) };
    });
  }

  async publish(user: AuthUser, id: string): Promise<Event> {
    const checked = await this.checkText(user, id);
    return this.change(user, id, async (events, event, now, tx, account) => {
      if (event.status !== 'DRAFT') throw new AppError('Only drafts can be published', 409);
      if (checked !== undefined) {
        this.assertChecked(
          checked,
          eventModerationFields({ ...event, tags: await events.readTags(id) })
        );
      }
      const { location } = await this.validate(account, event, tx);
      await this.ensureLocationAvailable(events, user.id, event.primaryLocationId);
      validatePublicationDates(event, now);
      if ((await events.countUpcoming(user.id, now)) >= EVENT_LIMITS.upcomingPerOrganizer) {
        throw new AppError('Upcoming event limit reached', 409);
      }

      const saved = await events.save({ ...event, status: 'PUBLISHED', publishedAt: now });
      await events.syncSchedule(saved, event.firstStartsAt);
      await events.replaceSnapshot(id, location);
      return { ...saved, tags: await events.readTags(id) };
    });
  }

  async cancel(user: AuthUser, id: string, reason: string): Promise<Event> {
    await this.textModeration?.assertAllowed(user.id, { cancellationReason: reason });
    return this.change(user, id, async (events, event, now, tx) => {
      if (
        (event.status !== 'PUBLISHED' && event.status !== 'FULL') ||
        (event.firstEndsAt && event.firstEndsAt <= now)
      ) {
        throw new AppError('Event cannot be cancelled in its current status', 409);
      }
      const cancellationReason = reason.trim();
      if (!cancellationReason || cancellationReason.length > EVENT_LIMITS.reasonMaxLength) {
        throw new AppError('A cancellation reason of 1 to 300 characters is required', 422);
      }
      const saved = await this.cancelEvent(events, event, cancellationReason, tx);
      return { ...saved, tags: await events.readTags(id) };
    });
  }

  async cancelUpcomingForAccountDeletion(organizerId: string, now: Date, tx: TransactionContext) {
    const events = this.events.inTransaction(tx);
    const upcoming = await events.lockUpcoming(organizerId, now);
    for (const event of upcoming) {
      await this.cancelEvent(events, event, 'Організатор подав запит на видалення акаунта', tx);
    }
  }

  private async cancelEvent(
    events: EventManagementRepository,
    event: Event,
    cancellationReason: string,
    tx: TransactionContext
  ): Promise<Event> {
    const saved = await events.save({ ...event, status: 'CANCELLED', cancellationReason });
    await events.syncSchedule(saved, event.firstStartsAt);
    if (this.notifications) {
      await publishEventNotification(
        this.notifications,
        tx,
        saved,
        'EVENT_CANCELLED',
        await events.listNotificationRecipients(saved, true),
        cancellationReason
      );
    }
    return saved;
  }

  delete(user: AuthUser, id: string): Promise<void> {
    return this.change(user, id, async (events, event, now) => {
      if (
        (event.status !== 'DRAFT' && event.status !== 'PUBLISHED') ||
        (event.status === 'PUBLISHED' && event.firstEndsAt && event.firstEndsAt <= now)
      ) {
        throw new AppError('Event cannot be deleted in its current status', 409);
      }
      if (await events.hasParticipantHistory(event)) {
        throw new AppError('Events with participant history cannot be deleted', 409);
      }
      if (await events.hasPendingApplications(id)) {
        throw new AppError('Events with pending applications cannot be deleted', 409);
      }
      await events.delete(id);
    });
  }

  duplicate(user: AuthUser, id: string): Promise<Event> {
    return this.change(user, id, async (events, event, _now, tx, account) => {
      if (event.isHiddenByAdmin) throw new AppError('Event not found', 404);
      const data = {
        ...event,
        firstStartsAt: null,
        firstEndsAt: null,
        tags: await events.readTags(id)
      };
      const { tags } = await this.validate(account, data, tx);
      await this.ensureLocationAvailable(events, user.id, data.primaryLocationId);
      const draft = await events.create(user.id, data);
      await events.replaceTags(draft.id, tags);
      return { ...draft, tags };
    });
  }

  private change<T>(
    user: AuthUser,
    id: string,
    execute: (
      events: ReturnType<EventManagementRepository['inTransaction']>,
      event: Event,
      now: Date,
      tx: TransactionContext,
      account: AuthUser
    ) => Promise<T>
  ): Promise<T> {
    return this.unitOfWork.run(async (tx) => {
      const events = this.events.inTransaction(tx);
      const account = await this.lockActiveOrganizer(events, user, tx);
      const event = await events.findOwned(id, user.id, true);
      if (!event) throw new AppError('Event not found', 404);
      return execute(events, event, this.clock(), tx, account);
    });
  }

  private async checkText(user: AuthUser, id: string, patch: Partial<CreateEventData> = {}) {
    if (!this.textModeration) return undefined;
    const event = await this.events.findOwned(id, user.id);
    if (!event) throw new AppError('Event not found', 404);
    const next = { ...event, ...patch, tags: patch.tags ?? (await this.events.readTags(id)) };
    if (patch.isFree && patch.priceText === undefined) next.priceText = null;
    const fields = eventModerationFields(next);
    await this.textModeration.assertAllowed(user.id, fields);
    return JSON.stringify(fields);
  }

  private assertChecked(checked: string, fields: ReturnType<typeof eventModerationFields>) {
    if (checked !== JSON.stringify(fields)) {
      throw new AppError('Event content changed during checking. Retry the request.', 409);
    }
  }

  private async lockActiveOrganizer(
    events: EventManagementRepository,
    user: AuthUser,
    tx: TransactionContext
  ): Promise<AuthUser> {
    await events.lockOrganizer(user.id);
    const account = await findCurrentAccountForUpdate(this.users, user, tx);
    if (!account) {
      throw new AppError('Account is unavailable', 403);
    }
    return account;
  }

  private async ensureLocationAvailable(
    events: EventManagementRepository,
    organizerId: string,
    locationId: string | null | undefined
  ): Promise<void> {
    if (locationId && (await events.hasForeignPrivateLocation(locationId, organizerId))) {
      throw new AppError('Event location not found', 422);
    }
  }

  private assertNewImages(ownerId: string, patch: Partial<CreateEventData>, previous?: Event) {
    if (!this.images) return;
    const oldUrls = new Set([previous?.coverUrl, ...(previous?.mediaUrls ?? [])]);
    for (const url of [patch.coverUrl, ...(patch.mediaUrls ?? [])]) {
      if (url && !oldUrls.has(url)) this.images.assertOwnedUrl(url, ownerId, 'EVENT');
    }
  }

  private async validate(
    user: AuthUser,
    data: CreateEventData,
    tx: TransactionContext,
    existingCategoryId?: string
  ) {
    if (!this.access.canCreateEventWithRestriction(user, data.ageRestriction, this.clock())) {
      throw new AppError('Event management is not allowed for this account', 403);
    }
    validateCreateEvent(data);
    validateEventTimezone(data.timezone ?? 'Europe/Kyiv');
    const tags = validateEventTags(data.tags ?? []);
    if ((data.mediaUrls?.length ?? 0) > EVENT_LIMITS.additionalPhotos) {
      throw new AppError('An event can have at most five additional photos', 422);
    }
    const category = await this.categories.findById(data.categoryId, tx);
    if (!category || (!category.isActive && category.id !== existingCategoryId)) {
      throw new AppError('Event category not found', 422);
    }
    const location = data.primaryLocationId
      ? await this.locations.findById(data.primaryLocationId, tx)
      : null;
    if (data.primaryLocationId && !location) throw new AppError('Event location not found', 422);
    return { location, tags };
  }
}
