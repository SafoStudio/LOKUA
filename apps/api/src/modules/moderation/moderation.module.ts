import type { DataSource } from 'typeorm';
import type { RequestHandler } from 'express';
import type { AuditLogger } from './application/index.js';
import {
  TextModerationService,
  selectTextModeration
} from './application/services/text-moderation.service.js';
import { PostgresTextModerationStore } from './infrastructure/persistence/adapters/text-moderation.store.js';
import { PostgresGenerationGate } from '../../common/database/postgres-generation-gate.js';
import { classifyText } from './infrastructure/ollama-text-classifier.js';
import type {
  AccessService,
  AuthUserProvider,
  UserBlockProvider,
  UserProvider,
  UserRole
} from '../users/index.js';
import type { NotificationPublisher } from '../notifications/index.js';
import { ChangeUserBirthDateUseCase } from './application/index.js';
import { AuditLogEntity, AuditLoggerAdapter } from './infrastructure/index.js';
import { createAdminUsersController } from './presentation/http/admin-users.controller.js';
import { createAdminUsersRouter } from './presentation/http/admin-users.routes.js';
import { TypeOrmUnitOfWork } from '../../common/index.js';
import { startBatchWorker } from '../../common/index.js';
import { ModerationUseCase } from './application/use-cases/moderation.use-case.js';
import { ModerationStore } from './infrastructure/persistence/adapters/moderation.store.js';
import { GetAdminStatisticsUseCase } from './application/use-cases/get-admin-statistics.use-case.js';
import { TypeOrmAdminStatisticsReader } from './infrastructure/persistence/adapters/admin-statistics.reader.js';
import { createAdminStatisticsRouter } from './presentation/http/admin-statistics.routes.js';
import {
  createAdminModerationRouter,
  createReportsRouter
} from './presentation/http/moderation.routes.js';

interface CreateModerationModuleDependencies {
  dataSource: DataSource;
  users: UserProvider;
  authUsers: AuthUserProvider;
  access: AccessService;
  blocks: UserBlockProvider;
  notifications: NotificationPublisher;
  requireAuth: RequestHandler;
  requireRole: (...roles: UserRole[]) => RequestHandler;
  textModerationMode: 'enforce' | 'off';
  textModerationUrl?: string;
}

export function createModerationModule({
  dataSource,
  users,
  authUsers,
  access,
  blocks,
  notifications,
  requireAuth,
  requireRole,
  textModerationMode,
  textModerationUrl
}: CreateModerationModuleDependencies) {
  const textStore =
    textModerationMode === 'enforce' && textModerationUrl
      ? new PostgresTextModerationStore(dataSource)
      : undefined;
  const classifier =
    textStore && textModerationUrl
      ? new TextModerationService(
          textStore,
          new PostgresGenerationGate(dataSource, 'moderation'),
          (fields) => classifyText(textModerationUrl, fields)
        )
      : undefined;
  const textModeration = selectTextModeration(textModerationMode, classifier);
  const audit: AuditLogger = new AuditLoggerAdapter(dataSource.getRepository(AuditLogEntity));
  const unitOfWork = new TypeOrmUnitOfWork(dataSource);
  const moderation = new ModerationUseCase(
    new ModerationStore(dataSource),
    unitOfWork,
    audit,
    access,
    authUsers,
    blocks,
    notifications,
    () => new Date()
  );

  const changeUserBirthDate = new ChangeUserBirthDateUseCase(unitOfWork, users, audit);

  const adminUsersController = createAdminUsersController({ changeUserBirthDate });

  const adminUsersRouter = createAdminUsersRouter({
    controller: adminUsersController,
    requireAuth,
    requireRole
  });
  adminUsersRouter.use(createAdminModerationRouter(moderation, requireAuth, requireRole));
  adminUsersRouter.use(
    createAdminStatisticsRouter(
      new GetAdminStatisticsUseCase(new TypeOrmAdminStatisticsReader(dataSource)),
      requireAuth,
      requireRole
    )
  );

  return {
    audit,
    textModeration,
    startTextCacheCleanup: () =>
      textStore
        ? startBatchWorker(
            () => textStore.deleteExpiredBatch(),
            60 * 60_000,
            'Text moderation cache cleanup failed'
          )
        : async () => {},
    adminUsersRouter,
    reportsRouter: createReportsRouter(requireAuth, moderation),
    startBlockExpiryWorker: () =>
      startBatchWorker(() => moderation.expireBlocks(), 60_000, 'Account block expiry failed')
  };
}

export type ModerationModule = ReturnType<typeof createModerationModule>;
