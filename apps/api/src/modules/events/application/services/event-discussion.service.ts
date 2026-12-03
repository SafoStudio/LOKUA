import { EVENT_LIMITS, EVENT_TIMING } from '../../domain/event-limits.js';
import { isCompletedEvent } from '../../domain/rules/event-lifecycle.rules.js';
import { findCurrentAccountForUpdate } from '../../../users/index.js';
import { AppError } from '../../../../common/index.js';
import type { TransactionContext, UnitOfWork } from '../../../../common/index.js';
import type {
  AccessService,
  AuthUser,
  AuthUserProvider,
  UserBlockProvider,
  UserProfileProvider
} from '../../../users/index.js';
import type { Event } from '../../domain/models/event.js';
import type { DiscussionComment } from '../../domain/models/discussion-comment.js';
import type {
  DiscussionCommentRepository,
  DiscussionQuery
} from '../ports/discussion-comment.repository.js';
import type { EventParticipationRepository } from '../ports/event-participation.repository.js';
import type { NotificationPublisher } from '../../../notifications/index.js';
import { publishEventNotification } from '../publish-event-notification.js';
import type { TextModeration } from '../../../moderation/index.js';

export class EventDiscussionService {
  constructor(
    private readonly events: EventParticipationRepository,
    private readonly comments: DiscussionCommentRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly access: AccessService,
    private readonly users: AuthUserProvider,
    private readonly blocks: UserBlockProvider,
    private readonly profiles: UserProfileProvider,
    private readonly clock: () => Date,
    private readonly notifications?: NotificationPublisher,
    private readonly textModeration?: TextModeration
  ) {}

  async list(eventId: string, user: AuthUser | null, query: DiscussionQuery) {
    if (user && this.access.isBlocked(user)) throw new AppError('Account is blocked', 403);
    if (query.archive) {
      if (!user) throw new AppError('Authentication required', 401);
      if (!this.access.canAccessAdmin(user, 'ADMIN')) {
        throw new AppError('Administrator access is required', 403);
      }
    }

    const event = await this.events.findEvent(eventId);
    const now = this.clock();
    if (!event || (query.archive && !isCompletedEvent(event, now))) {
      throw new AppError('Discussion not found', 404);
    }
    const blockedIds = query.archive ? [] : await this.visibleDiscussion(event, user, now);

    if (query.parentId) {
      const parent = await this.comments.find(eventId, query.parentId);
      if (
        !parent ||
        parent.parentId !== null ||
        (!query.archive && !this.canReadComment(parent, blockedIds))
      ) {
        throw new AppError('Comment not found', 404);
      }
    }
    const rows = await this.comments.list({
      ...query,
      eventId,
      limit: query.limit + 1,
      excludedAuthorIds: blockedIds
    });
    const page = rows.slice(0, query.limit);
    const profiles = await this.profiles.findByUserIds(page.map(({ authorId }) => authorId));
    const authors = new Map(
      page.map(({ authorId }) => [
        authorId,
        this.toAuthor(authorId, profiles.get(authorId) ?? null)
      ])
    );
    return {
      items: page.map((comment) => ({
        comment,
        author: authors.get(comment.authorId) ?? null,
        isOrganizer: comment.authorId === event.organizerId
      })),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null
    };
  }

  async create(user: AuthUser, eventId: string, text: string, parentId?: string) {
    await this.textModeration?.assertAllowed(user.id, { text });
    const { comment, isOrganizer } = await this.unitOfWork.run(async (tx) => {
      const { event, now, blockedIds } = await this.openDiscussion(user, eventId, tx);
      const comments = this.comments.inTransaction(tx);
      let parentAuthorId: string | undefined;
      if (parentId) {
        const parent = await comments.find(eventId, parentId);
        if (!parent || !this.canReadComment(parent, blockedIds)) {
          throw new AppError('Comment not found', 404);
        }
        if (parent.parentId !== null) throw new AppError('Replies cannot have replies', 422);
        parentAuthorId = parent.authorId;
      }
      const windowStart = new Date(now.getTime() - EVENT_TIMING.commentWindowMs);
      if (
        !(await comments.consumeQuota(user.id, now, windowStart, EVENT_LIMITS.commentsPerWindow))
      ) {
        throw new AppError('Comment posting limit exceeded', 429);
      }
      const saved = await comments.create({
        eventId,
        authorId: user.id,
        parentId: parentId ?? null,
        text,
        createdAt: now
      });
      if (event.organizerId !== user.id) {
        await publishEventNotification(this.notifications, tx, event, 'NEW_COMMENT', [
          event.organizerId
        ]);
      }
      if (parentAuthorId && parentAuthorId !== user.id) {
        await publishEventNotification(this.notifications, tx, event, 'COMMENT_REPLY', [
          parentAuthorId
        ]);
      }
      return { comment: saved, isOrganizer: event.organizerId === user.id };
    });
    return { comment, author: await this.author(comment.authorId), isOrganizer };
  }

  async edit(user: AuthUser, eventId: string, commentId: string, text: string) {
    await this.textModeration?.assertAllowed(user.id, { text });
    const { comment, isOrganizer } = await this.changeComment(
      user,
      eventId,
      commentId,
      async (comments, current, event) => {
        if (current.isArchived) throw new AppError('Comment not found', 404);
        if (current.authorId !== user.id)
          throw new AppError('Only the author can edit a comment', 403);
        const comment =
          current.text === text
            ? current
            : await comments.save({ ...current, text, isEdited: true });
        return { comment, isOrganizer: event.organizerId === current.authorId };
      }
    );
    return { comment, author: await this.author(comment.authorId), isOrganizer };
  }

  async remove(user: AuthUser, eventId: string, commentId: string) {
    await this.changeComment(
      user,
      eventId,
      commentId,
      async (comments, comment, event) => {
        if (comment.authorId !== user.id && event.organizerId !== user.id) {
          throw new AppError('Comment removal is not allowed', 403);
        }
        if (!comment.isArchived) await comments.save({ ...comment, isArchived: true });
      },
      true
    );
  }

  private changeComment<T>(
    user: AuthUser,
    eventId: string,
    commentId: string,
    change: (
      comments: DiscussionCommentRepository,
      comment: DiscussionComment,
      event: Event
    ) => Promise<T>,
    allowOrganizerModeration = false
  ): Promise<T> {
    return this.unitOfWork.run(async (tx) => {
      const { event, blockedIds } = await this.openDiscussion(user, eventId, tx);
      const comments = this.comments.inTransaction(tx);
      const comment = await comments.find(eventId, commentId);
      if (!comment) throw new AppError('Comment not found', 404);
      const canModerate = allowOrganizerModeration && event.organizerId === user.id;
      if (comment.isHiddenByAdmin || (!canModerate && blockedIds.includes(comment.authorId))) {
        throw new AppError('Comment not found', 404);
      }
      if (!canModerate && comment.parentId) {
        const parent = await comments.find(eventId, comment.parentId);
        if (!parent || !this.canReadComment(parent, blockedIds)) {
          throw new AppError('Comment not found', 404);
        }
      }
      return change(comments, comment, event);
    });
  }

  private async openDiscussion(user: AuthUser, eventId: string, tx: TransactionContext) {
    const account = await findCurrentAccountForUpdate(this.users, user, tx);
    if (!account || !this.access.canPostEventContent(account)) {
      throw new AppError('The account is not eligible to manage comments', 403);
    }

    const event = await this.events.inTransaction(tx).lockEvent(eventId);
    if (!event) throw new AppError('Discussion not found', 404);
    const now = this.clock();
    const blockedIds = await this.visibleDiscussion(event, account, now, tx);
    return { event, now, blockedIds };
  }

  private async visibleDiscussion(
    event: Event,
    user: AuthUser | null,
    now: Date,
    tx?: TransactionContext
  ): Promise<string[]> {
    if (
      (event.status !== 'PUBLISHED' && event.status !== 'FULL') ||
      !event.firstEndsAt ||
      event.firstEndsAt <= now
    ) {
      throw new AppError('Discussion not found', 404);
    }
    const admin = user !== null && this.access.canAccessAdmin(user, 'ADMIN');
    if (event.isHiddenByAdmin && !admin) throw new AppError('Discussion not found', 404);
    if (!admin && user?.id !== event.organizerId) {
      if (
        !this.access.canViewEvent(user, event.ageRestriction, now) ||
        (user && (await this.blocks.listBlockerIds(user.id, tx)).includes(event.organizerId))
      ) {
        throw new AppError('Discussion not found', 404);
      }
    }
    return user ? this.blocks.listBlockedIds(user.id, tx) : [];
  }

  private canReadComment(comment: DiscussionComment, blockedIds: string[]): boolean {
    return (
      !comment.isArchived && !comment.isHiddenByAdmin && !blockedIds.includes(comment.authorId)
    );
  }

  private async author(id: string) {
    const profile = await this.profiles.findByUserId(id);
    return this.toAuthor(id, profile);
  }

  private toAuthor(id: string, profile: Awaited<ReturnType<UserProfileProvider['findByUserId']>>) {
    if (profile?.status === 'PENDING_DELETION' || profile?.status === 'DELETED') return null;
    return { id, name: profile?.name ?? null, avatarUrl: profile?.avatarUrl ?? null };
  }
}
