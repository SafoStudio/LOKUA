import {
  isParticipationOpen,
  canStartParticipation
} from '../../domain/rules/event-participation.rules.js';
import { AppError } from '../../../../common/index.js';
import type { LocationProvider } from '../../../geolocation/index.js';
import type {
  AccessService,
  AuthUser,
  UserBlockProvider,
  UserProfileProvider
} from '../../../users/index.js';
import type { EventLocationSnapshot } from '../ports/event.repository.js';
import type { EventManagementRepository } from '../ports/event-management.repository.js';
import type { EventParticipationRepository } from '../ports/event-participation.repository.js';
import type { EventReviewService } from '../services/event-review.service.js';
import { eventPerson } from '../event-person.js';
import { canViewEventContent } from '../event-visibility.js';

export class GetEventByIdUseCase {
  constructor(
    private readonly events: Pick<
      EventParticipationRepository,
      'findEvent' | 'findEventBySlug' | 'findParticipation' | 'countApproved' | 'listParticipations'
    >,
    private readonly management: Pick<
      EventManagementRepository,
      'readTags' | 'hasForeignPrivateLocation'
    > & {
      findLocationSnapshot(
        eventId: string,
        locationId: string
      ): Promise<EventLocationSnapshot | null>;
    },
    private readonly access: AccessService,
    private readonly blocks: UserBlockProvider,
    private readonly profiles: UserProfileProvider,
    private readonly locations: Pick<LocationProvider, 'findById'>,
    private readonly reviews: Pick<
      EventReviewService,
      'rating' | 'eventRating' | 'preview' | 'organizerPreview' | 'canReview'
    >,
    private readonly clock: () => Date
  ) {}

  async execute(reference: string, user: AuthUser | null) {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const event = uuid.test(reference)
      ? await this.events.findEvent(reference)
      : await this.events.findEventBySlug(reference);
    if (!event) throw new AppError('Event not found', 404);
    const id = event.id;

    const viewer = user && !this.access.isBlocked(user) ? user : null;
    const owner = viewer?.id === event.organizerId;
    const admin = viewer !== null && this.access.canAccessAdmin(viewer, 'ADMIN');
    const privileged = owner || admin;
    if (event.isHiddenByAdmin && !admin) throw new AppError('Event not found', 404);
    if (event.status === 'DRAFT') {
      if (!privileged) throw new AppError('Event not found', 404);
      const locationId = event.primaryLocationId;
      const [tags, location] = await Promise.all([
        this.management.readTags(id),
        locationId &&
        (admin || !(await this.management.hasForeignPrivateLocation(locationId, event.organizerId)))
          ? this.locations.findById(locationId)
          : null
      ]);
      return {
        kind: 'DRAFT' as const,
        event: { ...event, tags },
        location: location
          ? this.toLocation(
              { ...location, districtName: null, coordinates: location.exactCoordinates },
              true
            )
          : null
      };
    }

    const now = this.clock();
    const [blockerIds, blockedIds] = viewer
      ? await Promise.all([
          this.blocks.listBlockerIds(viewer.id),
          this.blocks.listRelatedUserIds(viewer.id)
        ])
      : [[], []];
    if (
      !canViewEventContent(event, {
        user: viewer,
        access: this.access,
        blockerIds,
        now
      })
    ) {
      throw new AppError('Event not found', 404);
    }

    const participation =
      viewer && !owner ? await this.events.findParticipation(id, viewer.id) : null;
    const participationStatus = participation?.status ?? null;
    const approved = participationStatus === 'APPROVED';
    const pending = participationStatus === 'PENDING';
    if (event.status === 'CANCELLED' && !privileged && !approved && !pending) {
      throw new AppError('Event not found', 404);
    }

    const eligibleParticipant =
      viewer !== null && this.access.canJoinEvent(viewer, event.ageRestriction, now);
    const canSeeExact = privileged || (approved && eligibleParticipant);
    const locationId = event.primaryLocationId;
    const [
      tags,
      approvedParticipantCount,
      snapshot,
      participants,
      foreignPrivateLocation,
      rating,
      eventRating,
      reviews,
      organizerReviews,
      canReview
    ] = await Promise.all([
      this.management.readTags(id),
      this.events.countApproved(event),
      locationId ? this.management.findLocationSnapshot(id, locationId) : null,
      viewer
        ? this.events.listParticipations({
            eventId: id,
            status: 'APPROVED',
            limit: 5,
            excludedUserIds: [event.organizerId, ...blockedIds]
          })
        : [],
      canSeeExact && !admin && locationId
        ? this.management.hasForeignPrivateLocation(locationId, event.organizerId)
        : false,
      this.reviews.rating(event.organizerId),
      event.status === 'COMPLETED'
        ? this.reviews.eventRating(id)
        : { rating: null, ratingCount: 0 },
      event.status === 'COMPLETED'
        ? this.reviews.preview(event.organizerId, blockedIds, id)
        : { items: [], nextCursor: null },
      (event.status === 'PUBLISHED' || event.status === 'FULL') &&
      event.firstStartsAt &&
      event.firstStartsAt > now
        ? this.reviews.organizerPreview(event.organizerId, viewer, blockedIds, now)
        : { items: [], nextCursor: null },
      viewer && approved && eligibleParticipant
        ? this.reviews.canReview(event, viewer.id, now)
        : false
    ]);
    // Finalized account deletion clears the snapshot address and replaces its point.
    const exactLocation = canSeeExact && !foreignPrivateLocation && Boolean(snapshot?.address);
    const profiles = await this.profiles.findByUserIds([
      event.organizerId,
      ...participants.map(({ userId }) => userId)
    ]);
    const organizer = profiles.get(event.organizerId) ?? null;
    const participantProfiles = participants.map(({ userId }) =>
      eventPerson(userId, profiles.get(userId) ?? null)
    );
    const participantAvatars = participantProfiles.flatMap(({ id, avatarUrl }) =>
      id ? [{ id, avatarUrl }] : []
    );
    const availablePlaces =
      event.capacityLimit === null
        ? null
        : Math.max(0, event.capacityLimit - approvedParticipantCount);
    const open = isParticipationOpen(event, now);
    const canJoin =
      eligibleParticipant && !owner && open && canStartParticipation(participationStatus);

    return {
      kind: 'DETAIL' as const,
      event,
      tags,
      organizer: {
        ...eventPerson(event.organizerId, organizer),
        ...rating
      },
      reviews,
      eventRating,
      organizerReviews,
      approvedParticipantCount,
      availablePlaces,
      participantAvatars,
      participationStatus,
      actions: {
        canJoin: canJoin && event.participationMode === 'FREE' && availablePlaces !== 0,
        canApply: canJoin && event.participationMode === 'REQUEST',
        canCancelParticipation: open && (approved || pending),
        canReview
      },
      location:
        event.format === 'OFFLINE' && snapshot ? this.toLocation(snapshot, exactLocation) : null,
      onlineUrl: event.format === 'ONLINE' && canSeeExact ? event.onlineUrl : null
    };
  }

  private toLocation(snapshot: EventLocationSnapshot, exact: boolean) {
    const { cityId, districtId, districtName, countryCode } = snapshot;
    return {
      cityId,
      districtId,
      districtName,
      countryCode,
      isExact: exact,
      coordinates: exact ? snapshot.coordinates : snapshot.publicCoordinates,
      name: exact ? snapshot.name : null,
      address: exact ? snapshot.address : null
    };
  }
}
