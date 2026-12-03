import { EVENT_LIMITS } from '../../domain/event-limits.js';
import { isReviewWindowOpen } from '../../domain/rules/event-review.rules.js';
import { findCurrentAccountForUpdate } from '../../../users/index.js';
import { AppError } from '../../../../common/index.js';
import { calculateAge } from '../../../users/index.js';
import type { TransactionContext, UnitOfWork } from '../../../../common/index.js';
import type {
  AccessService,
  AuthUser,
  AuthUserProvider,
  UserBlockProvider,
  UserProfileProvider
} from '../../../users/index.js';
import type { Event } from '../../domain/models/event.js';
import type { EventReview } from '../../domain/models/event-review.js';
import type { EventManagementRepository } from '../ports/event-management.repository.js';
import type { EventRepository } from '../ports/event.repository.js';
import type { EventParticipationRepository } from '../ports/event-participation.repository.js';
import type { NotificationPublisher } from '../../../notifications/index.js';
import { publishEventNotification } from '../publish-event-notification.js';
import { eventPerson } from '../event-person.js';
import type { TextModeration } from '../../../moderation/index.js';
import type {
  EventReviewRepository,
  ReviewListQuery,
  ReviewPageQuery
} from '../ports/event-review.repository.js';

const previewLimit = 3;

export class EventReviewService {
  constructor(
    private readonly events: Pick<EventParticipationRepository, 'findEvent' | 'inTransaction'>,
    private readonly history: Pick<EventRepository, 'findOrganizerHistory'>,
    private readonly management: Pick<EventManagementRepository, 'inTransaction'>,
    private readonly reviews: EventReviewRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly access: AccessService,
    private readonly users: AuthUserProvider,
    private readonly blocks: UserBlockProvider,
    private readonly profiles: UserProfileProvider,
    private readonly clock: () => Date,
    private readonly notifications?: NotificationPublisher,
    private readonly textModeration?: TextModeration
  ) {}

  rating(organizerId: string) {
    return this.reviews.getOrganizerRating(organizerId);
  }

  eventRating(eventId: string) {
    return this.reviews.getEventRating(eventId);
  }

  preview(organizerId: string, blockedAuthorIds: string[], eventId: string) {
    return this.page({ organizerId, blockedAuthorIds, eventId, limit: previewLimit });
  }

  organizerPreview(
    organizerId: string,
    user: AuthUser | null,
    blockedAuthorIds: string[],
    now: Date
  ) {
    return this.page({
      organizerId,
      blockedAuthorIds,
      ageRestrictions: this.visibleAgeRestrictions(organizerId, user, now),
      limit: previewLimit
    });
  }

  async canReview(event: Event, authorId: string, now: Date): Promise<boolean> {
    return (
      event.organizerId !== authorId &&
      isReviewWindowOpen(event, now) &&
      !(await this.reviews.findByAuthor(event.id, authorId))
    );
  }

  async listForEvent(eventId: string, user: AuthUser | null, query: ReviewPageQuery) {
    const event = await this.events.findEvent(eventId);
    if (!event || event.status !== 'COMPLETED') throw new AppError('Event not found', 404);
    const [blockerIds, blockedAuthorIds] = user
      ? await Promise.all([
          this.blocks.listBlockerIds(user.id),
          this.blocks.listRelatedUserIds(user.id)
        ])
      : [[], []];
    this.ensureEventVisibility(event, user, blockerIds, this.clock());
    return this.page({ ...query, organizerId: event.organizerId, eventId, blockedAuthorIds });
  }

  async profile(organizerId: string, user: AuthUser | null) {
    const { profile, filters } = await this.profileContext(organizerId, user);
    const [rating, reviews, history] = await Promise.all([
      this.rating(organizerId),
      this.page({ ...filters, limit: previewLimit }),
      this.history.findOrganizerHistory({
        organizerId,
        ageRestrictions: filters.ageRestrictions,
        limit: previewLimit
      })
    ]);
    const age = user ? calculateAge(profile.birthDate ?? null, this.clock()) : undefined;
    return { profile, age, rating, reviews, history };
  }

  async listOrganizerHistory(organizerId: string, user: AuthUser | null, query: ReviewPageQuery) {
    const { filters } = await this.profileContext(organizerId, user);
    return this.history.findOrganizerHistory({
      ...query,
      organizerId,
      ageRestrictions: filters.ageRestrictions
    });
  }

  async listForOrganizer(organizerId: string, user: AuthUser | null, query: ReviewPageQuery) {
    const { filters } = await this.profileContext(organizerId, user);
    return this.page({ ...query, ...filters });
  }

  async create(user: AuthUser, eventId: string, rating: number, text: string | null) {
    await this.textModeration?.assertAllowed(user.id, { text });
    const review = await this.unitOfWork.run(async (tx) => {
      const { event, reviews } = await this.reviewContext(user, eventId, tx);
      if (await reviews.findByAuthor(eventId, user.id)) {
        throw new AppError('The participant has already reviewed this event', 409);
      }
      const saved = await reviews.create({ eventId, authorId: user.id, rating, text });
      await publishEventNotification(this.notifications, tx, event, 'NEW_REVIEW', [
        event.organizerId
      ]);
      return saved;
    });
    return this.withAuthor(review);
  }

  async edit(
    user: AuthUser,
    eventId: string,
    reviewId: string,
    patch: { rating?: number; text?: string | null }
  ) {
    await this.textModeration?.assertAllowed(user.id, { text: patch.text });
    const review = await this.unitOfWork.run(async (tx) => {
      const { reviews } = await this.reviewContext(user, eventId, tx);
      const current = await reviews.find(eventId, reviewId);
      if (!current || current.authorId !== user.id || current.isHiddenByAdmin) {
        throw new AppError('Review not found', 404);
      }
      return reviews.save({
        ...current,
        rating: patch.rating ?? current.rating,
        text: patch.text === undefined ? current.text : patch.text
      });
    });
    return this.withAuthor(review);
  }

  async reply(user: AuthUser, eventId: string, reviewId: string, text: string) {
    await this.textModeration?.assertAllowed(user.id, { organizerReply: text });
    const review = await this.unitOfWork.run(async (tx) => {
      const { event, reviews, current } = await this.lockOwnedReview(user, eventId, reviewId, tx);
      if (current.organizerReply !== null)
        throw new AppError('The review already has a reply', 409);
      const saved = await reviews.save({
        ...current,
        organizerReply: text,
        organizerReplyAt: this.clock()
      });
      await publishEventNotification(this.notifications, tx, event, 'REVIEW_REPLY', [
        saved.authorId
      ]);
      return saved;
    });
    return this.withAuthor(review);
  }

  async pin(user: AuthUser, eventId: string, reviewId: string, isPinned: boolean) {
    const review = await this.unitOfWork.run(async (tx) => {
      await this.management.inTransaction(tx).lockOrganizer(user.id);
      const { reviews, current } = await this.lockOwnedReview(user, eventId, reviewId, tx);
      if (current.isPinned === isPinned) return current;
      if (isPinned && (await reviews.countPinned(user.id)) >= EVENT_LIMITS.pinnedReviews) {
        throw new AppError('The organizer can pin at most three reviews', 409);
      }
      return reviews.save({ ...current, isPinned });
    });
    return this.withAuthor(review);
  }

  private async page(query: ReviewListQuery) {
    const rows = await this.reviews.list({ ...query, limit: query.limit + 1 });
    const page = rows.slice(0, query.limit);
    const profiles = await this.profiles.findByUserIds(page.map(({ authorId }) => authorId));
    const items = page.map((review) => ({
      review,
      author: eventPerson(review.authorId, profiles.get(review.authorId) ?? null)
    }));
    return {
      items,
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null
    };
  }

  private async profileContext(organizerId: string, user: AuthUser | null) {
    const blockedAuthorIds = user ? await this.blocks.listRelatedUserIds(user.id) : [];
    if (blockedAuthorIds.includes(organizerId)) throw new AppError('Profile not found', 404);
    const profile = await this.profiles.findByUserId(organizerId);
    if (!profile?.onboardingCompleted || profile.status !== 'ACTIVE') {
      throw new AppError('Profile not found', 404);
    }
    const ageRestrictions = this.visibleAgeRestrictions(organizerId, user, this.clock());
    return { profile, filters: { organizerId, blockedAuthorIds, ageRestrictions } };
  }

  private visibleAgeRestrictions(organizerId: string, user: AuthUser | null, now: Date) {
    return user?.id === organizerId || (user && this.access.canAccessAdmin(user, 'ADMIN'))
      ? undefined
      : this.access.visibleEventAgeRestrictions(user, now);
  }

  private async reviewContext(user: AuthUser, eventId: string, tx: TransactionContext) {
    const account = await this.lockReviewAccount(user, tx);
    const { event, events } = await this.lockCompletedEvent(eventId, tx);
    const now = this.clock();
    const blockedIds = await this.blocks.listBlockerIds(user.id, tx);
    this.ensureEventVisibility(event, account, blockedIds, now);
    if (
      !this.access.canJoinEvent(account, event.ageRestriction, now) ||
      event.organizerId === user.id ||
      (await events.findParticipation(eventId, user.id))?.status !== 'APPROVED'
    ) {
      throw new AppError(
        'Approved participation and an eligible account are required to review the event',
        403
      );
    }
    if (!isReviewWindowOpen(event, now)) throw new AppError('The review period is closed', 409);
    return { event, reviews: this.reviews.inTransaction(tx) };
  }

  private ensureEventVisibility(
    event: Event,
    user: AuthUser | null,
    blockedIds: string[],
    now: Date
  ) {
    if (user && this.access.canAccessAdmin(user, 'ADMIN')) return;
    if (
      event.isHiddenByAdmin ||
      (user?.id !== event.organizerId &&
        (blockedIds.includes(event.organizerId) ||
          !this.access.canViewEvent(user, event.ageRestriction, now)))
    ) {
      throw new AppError('Event not found', 404);
    }
  }

  private async lockReviewAccount(user: AuthUser, tx: TransactionContext): Promise<AuthUser> {
    const account = await findCurrentAccountForUpdate(this.users, user, tx);
    if (!account || !this.access.canPostEventContent(account)) {
      throw new AppError('The account is not eligible to manage reviews', 403);
    }
    return account;
  }

  private async lockCompletedEvent(eventId: string, tx: TransactionContext) {
    const events = this.events.inTransaction(tx);
    const event = await events.lockEvent(eventId);
    if (!event || event.status !== 'COMPLETED') throw new AppError('Event not found', 404);
    return { event, events };
  }

  private async lockOwnedReview(
    user: AuthUser,
    eventId: string,
    reviewId: string,
    tx: TransactionContext
  ) {
    await this.lockReviewAccount(user, tx);
    const { event } = await this.lockCompletedEvent(eventId, tx);
    if (event.isHiddenByAdmin || event.organizerId !== user.id) {
      throw new AppError('Review not found', 404);
    }
    const reviews = this.reviews.inTransaction(tx);
    const current = await reviews.find(eventId, reviewId);
    if (!current || current.isHiddenByAdmin) throw new AppError('Review not found', 404);
    return { event, reviews, current };
  }

  private async withAuthor(review: EventReview) {
    return { review, author: await this.author(review.authorId) };
  }

  private async author(id: string) {
    const profile = await this.profiles.findByUserId(id);
    return eventPerson(id, profile);
  }
}
