import { AppError } from '../../../../common/index.js';
import { calculateAge } from '../../../users/index.js';
import type {
  AccessService,
  AuthUser,
  UserBlockProvider,
  UserProfileProvider
} from '../../../users/index.js';
import type { EventParticipationRepository } from '../ports/event-participation.repository.js';
import { eventPerson } from '../event-person.js';
import { canViewEventContent } from '../event-visibility.js';

export interface ParticipationPageQuery {
  limit: number;
  cursor?: string;
}

export class ListEventParticipationUseCase {
  constructor(
    private readonly events: EventParticipationRepository,
    private readonly access: AccessService,
    private readonly blocks: UserBlockProvider,
    private readonly profiles: UserProfileProvider,
    private readonly clock: () => Date
  ) {}

  async execute(
    user: AuthUser,
    eventId: string,
    kind: 'APPLICATIONS' | 'PARTICIPANTS',
    query: ParticipationPageQuery
  ) {
    const event = await this.events.findEvent(eventId);
    if (!event || event.status === 'DRAFT') throw new AppError('Event not found', 404);

    const owner = event.organizerId === user.id;
    const admin = this.access.canAccessAdmin(user, 'ADMIN');
    const applications = kind === 'APPLICATIONS';
    if ((event.isHiddenByAdmin && !admin) || (applications && !owner)) {
      throw new AppError('Event not found', 404);
    }

    const now = this.clock();
    let blockedUserIds: string[] = [];
    if (applications || (owner && !admin)) {
      if (!this.access.canPostEventContent(user)) {
        throw new AppError('Event participation management is not allowed for this account', 403);
      }
    } else if (!admin) {
      const blockerIds = await this.blocks.listBlockerIds(user.id);
      if (!canViewEventContent(event, { user, access: this.access, blockerIds, now })) {
        throw new AppError('Event not found', 404);
      }
      if (
        !this.access.canJoinEvent(user, event.ageRestriction, now) ||
        (await this.events.findParticipation(eventId, user.id))?.status !== 'APPROVED'
      ) {
        throw new AppError('Participant access is required', 403);
      }
      blockedUserIds = await this.blocks.listRelatedUserIds(user.id);
    }

    const rows = await this.events.listParticipations({
      eventId,
      status: applications ? 'PENDING' : 'APPROVED',
      after: query.cursor,
      limit: query.limit + 1,
      excludedUserIds: [event.organizerId, ...blockedUserIds]
    });
    const page = rows.slice(0, query.limit);
    const profiles = await this.profiles.findByUserIds([
      ...page.map(({ userId }) => userId),
      ...(applications ? [] : [event.organizerId])
    ]);
    const items = page.map((participation) => ({
      participation,
      profile: this.profile(participation.userId, profiles.get(participation.userId) ?? null, now)
    }));
    const organizer = applications
      ? null
      : this.profile(event.organizerId, profiles.get(event.organizerId) ?? null, now);
    return {
      items,
      organizer,
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null
    };
  }

  private profile(
    userId: string,
    profile: Awaited<ReturnType<UserProfileProvider['findByUserId']>>,
    now: Date
  ) {
    const person = eventPerson(userId, profile);
    const details = profile?.status === 'ACTIVE' ? profile : null;
    const socialLinks = details?.socialLinks;
    return {
      id: person.id,
      name: details?.name ?? (profile?.status === 'DELETED' ? person.name : null),
      avatarUrl: details?.avatarUrl ?? null,
      age: calculateAge(details?.birthDate ?? null, now),
      photoUrls: details?.photoUrls ?? [],
      cityId: details?.cityId ?? null,
      interestIds: details?.interestIds ?? [],
      bio: details?.bio ?? null,
      languages: details?.languages ?? null,
      socialLinks: socialLinks
        ? Object.fromEntries(
            Object.entries(socialLinks).filter(([, url]) => /^https?:\/\//i.test(url))
          )
        : null
    };
  }
}
