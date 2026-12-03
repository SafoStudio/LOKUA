import { MyEventsRepositoryAdapter } from './infrastructure/persistence/adapters/my-events.repository.adapter.js';
import { EventParticipationRepositoryAdapter } from './infrastructure/persistence/adapters/event-participation.repository.adapter.js';
import { EventManagementRepositoryAdapter } from './infrastructure/persistence/adapters/event-management.repository.adapter.js';
import type { DataSource } from 'typeorm';
import type { RequestHandler } from 'express';
import type { RequestRateLimitFactory } from '../../middlewares/request-rate-limit.js';
import { TypeOrmUnitOfWork } from '../../common/index.js';
import type { TransactionContext } from '../../common/index.js';
import type { CategoryProvider, CityProvider } from '../dictionaries/index.js';
import type { LocationProvider } from '../geolocation/index.js';
import type { NotificationPublisher } from '../notifications/index.js';
import type { ImageOwnership } from '../storage/index.js';
import type { TextModeration } from '../moderation/index.js';
import { EventManagementService } from './application/services/event-management.service.js';
import { EventParticipationService } from './application/services/event-participation.service.js';
import { ListEventParticipationUseCase } from './application/use-cases/list-event-participation.use-case.js';
import { GetMyEventsUseCase } from './application/use-cases/get-my-events.use-case.js';
import { AdvanceEventLifecycleUseCase } from './application/use-cases/advance-event-lifecycle.use-case.js';
import { EventDiscussionService } from './application/services/event-discussion.service.js';
import { EventReviewService } from './application/services/event-review.service.js';
import { startEventLifecycleWorker } from './infrastructure/event-lifecycle.worker.js';
import { EventLifecycleRepositoryAdapter } from './infrastructure/persistence/adapters/event-lifecycle.repository.adapter.js';
import { DiscussionCommentRepositoryAdapter } from './infrastructure/persistence/adapters/discussion-comment.repository.adapter.js';
import { EventReviewRepositoryAdapter } from './infrastructure/persistence/adapters/event-review.repository.adapter.js';
import { EventFeedRepositoryAdapter } from './infrastructure/persistence/adapters/event-feed.repository.adapter.js';
import type {
  AccessService,
  AuthUserProvider,
  UserBlockProvider,
  UserProfileProvider
} from '../users/index.js';
import { DiscussionCommentEntity } from './infrastructure/persistence/entities/discussion-comment.entity.js';
import { EventEntity } from './infrastructure/persistence/entities/event.entity.js';
import { EventReviewEntity } from './infrastructure/persistence/entities/event-review.entity.js';
import { GetEventsUseCase } from './application/use-cases/get-events.use-case.js';
import { GetEventByIdUseCase } from './application/use-cases/get-event-by-id.use-case.js';
import { createEventsController } from './presentation/http/events.controller.js';
import { createDiscussionController } from './presentation/http/discussion.controller.js';
import { createEventReviewController } from './presentation/http/event-review.controller.js';
import { createEventsRouter } from './presentation/http/events.routes.js';
import { createOrganizerProfilesRouter } from './presentation/http/organizer-profiles.routes.js';

export interface CreateEventsModuleDependencies {
  clock?: () => Date;
  dataSource: DataSource;
  access: AccessService;
  cities: CityProvider;
  profiles: UserProfileProvider;
  blocks: UserBlockProvider;
  authUsers: AuthUserProvider;
  categories: CategoryProvider;
  locations: LocationProvider;
  optionalAuth: RequestHandler;
  requireAuth: RequestHandler;
  notifications?: NotificationPublisher;
  images?: ImageOwnership;
  rateLimit?: RequestRateLimitFactory;
  textModeration?: TextModeration;
}

export function createEventsModule({
  clock = () => new Date(),
  dataSource,
  access,
  categories,
  locations,
  cities,
  profiles,
  blocks,
  authUsers,
  optionalAuth,
  requireAuth,
  notifications,
  images,
  rateLimit,
  textModeration
}: CreateEventsModuleDependencies) {
  const eventRows = dataSource.getRepository(EventEntity);
  const eventRepository = new EventManagementRepositoryAdapter(eventRows);
  const participationRepository = new EventParticipationRepositoryAdapter(eventRows);
  const feedRepository = new EventFeedRepositoryAdapter(eventRows);

  const unitOfWork = new TypeOrmUnitOfWork(dataSource);
  const reviews = new EventReviewService(
    participationRepository,
    feedRepository,
    eventRepository,
    new EventReviewRepositoryAdapter(dataSource.getRepository(EventReviewEntity)),
    unitOfWork,
    access,
    authUsers,
    blocks,
    profiles,
    clock,
    notifications,
    textModeration
  );
  const discussion = new EventDiscussionService(
    participationRepository,
    new DiscussionCommentRepositoryAdapter(dataSource.getRepository(DiscussionCommentEntity)),
    unitOfWork,
    access,
    authUsers,
    blocks,
    profiles,
    clock,
    notifications,
    textModeration
  );
  const advanceEventLifecycle = new AdvanceEventLifecycleUseCase(
    new EventLifecycleRepositoryAdapter(notifications),
    unitOfWork,
    clock
  );
  const manageParticipation = new EventParticipationService(
    participationRepository,
    unitOfWork,
    authUsers,
    access,
    blocks,
    clock,
    notifications,
    textModeration
  );
  const manageEvent = new EventManagementService(
    eventRepository,
    unitOfWork,
    access,
    authUsers,
    categories,
    locations,
    clock,
    notifications,
    images,
    textModeration
  );
  const getEvents = new GetEventsUseCase(feedRepository, access, cities, profiles, blocks, clock);
  const getMyEvents = new GetMyEventsUseCase(
    new MyEventsRepositoryAdapter(eventRows),
    access,
    blocks,
    clock
  );
  const getEventById = new GetEventByIdUseCase(
    participationRepository,
    eventRepository,
    access,
    blocks,
    profiles,
    locations,
    reviews,
    clock
  );

  const listParticipation = new ListEventParticipationUseCase(
    participationRepository,
    access,
    blocks,
    profiles,
    clock
  );
  const controller = createEventsController({
    listParticipation,
    manageParticipation,
    manageEvent,
    getEvents,
    getMyEvents,
    getEventById
  });

  const reviewController = createEventReviewController(reviews);
  const router = createEventsRouter({
    requireAuth,
    optionalAuth,
    controller,
    discussion: createDiscussionController(discussion),
    reviews: reviewController,
    rateLimit
  });

  return {
    lockOrganizerForAccountChange: (id: string, tx: TransactionContext) =>
      eventRepository.inTransaction(tx).lockOrganizer(id),
    cancelUpcomingForAccountDeletion:
      manageEvent.cancelUpcomingForAccountDeletion.bind(manageEvent),
    getEvents,
    getEventById,
    startLifecycleWorker: () => startEventLifecycleWorker(() => advanceEventLifecycle.execute()),
    profilesRouter: createOrganizerProfilesRouter(optionalAuth, reviewController),
    router
  };
}

export type EventsModule = ReturnType<typeof createEventsModule>;
