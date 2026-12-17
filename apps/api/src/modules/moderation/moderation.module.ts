import type { DataSource } from 'typeorm';
import { Router, type RequestHandler } from 'express';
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
import { ReportsUseCase } from './application/use-cases/reports.use-case.js';
import { AccountModerationUseCase } from './application/use-cases/account-moderation.use-case.js';
import { ContentVisibilityUseCase } from './application/use-cases/content-visibility.use-case.js';
import { ReportWorkflow } from './application/services/report-workflow.service.js';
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
  const store = new ModerationStore(dataSource);
  const clock = () => new Date();
  const workflow = new ReportWorkflow(store, audit, clock);
  const moderation = {
    accounts: new AccountModerationUseCase(
      store,
      unitOfWork,
      audit,
      authUsers,
      notifications,
      clock
    ),
    reports: new ReportsUseCase(
      store,
      unitOfWork,
      audit,
      access,
      authUsers,
      blocks,
      workflow,
      clock
    ),
    content: new ContentVisibilityUseCase(store, unitOfWork, audit, authUsers, workflow)
  };

  const changeUserBirthDate = new ChangeUserBirthDateUseCase(unitOfWork, users, audit);

  const adminUsersController = createAdminUsersController({ changeUserBirthDate });

  const adminUsersRouter = Router();
  adminUsersRouter.use(requireAuth, requireRole('ADMIN'), (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  adminUsersRouter.use(createAdminUsersRouter(adminUsersController));
  adminUsersRouter.use(createAdminModerationRouter(moderation));
  adminUsersRouter.use(
    createAdminStatisticsRouter(
      new GetAdminStatisticsUseCase(new TypeOrmAdminStatisticsReader(dataSource))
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
      startBatchWorker(
        () => moderation.accounts.expireBlocks(),
        60_000,
        'Account block expiry failed'
      )
  };
}

export type ModerationModule = ReturnType<typeof createModerationModule>;
