import { canViewEventContent } from '../../../events/application/event-visibility.js';
import { AppError } from '../../../../common/index.js';
import type { UnitOfWork } from '../../../../common/index.js';
import type { AuthUser, AuthUserProvider } from '../../../users/index.js';
import type { ModerationStorePort, AuditLogger } from '../index.js';
import { requireCurrentAdmin } from '../current-admin.js';
import { createHash } from 'node:crypto';
import type { AccessService, UserBlockProvider } from '../../../users/index.js';
import type { ReportObjectType, ReportStatus } from '../../domain/index.js';
import type { ReportWorkflow } from '../services/report-workflow.service.js';

// JSONB orders nested keys deterministically. Visibility and lifecycle changes are not edits.
export function targetDigest(content: Record<string, unknown>) {
  const entries = Object.entries(content)
    .filter(([key]) => !['isHiddenByAdmin', 'isArchived', 'status'].includes(key))
    .sort(([a], [b]) => a.localeCompare(b));
  return createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}

export class ReportsUseCase {
  constructor(
    private readonly store: ModerationStorePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLogger,
    private readonly access: AccessService,
    private readonly users: AuthUserProvider,
    private readonly blocks: UserBlockProvider,
    private readonly workflow: ReportWorkflow,
    private readonly clock: () => Date
  ) {}

  submit(
    user: AuthUser,
    data: { objectType: ReportObjectType; objectId: string; reason: string; text?: string }
  ) {
    return this.unitOfWork.run(async (tx) => {
      const account = await this.users.findById(user.id, tx, true);
      if (
        !account ||
        account.sessionVersion !== user.sessionVersion ||
        !this.access.canPostEventContent(account)
      ) {
        throw new AppError('Reporting is not allowed', 403);
      }
      const now = this.clock();
      const target = await this.store.target(data.objectType, data.objectId, tx);
      if (!target?.visible || target.eventStatus === 'DRAFT')
        throw new AppError('Report target not found', 404);
      const excluded =
        data.objectType === 'COMMENT'
          ? await this.blocks.listBlockedIds(user.id, tx)
          : data.objectType === 'EVENT'
            ? []
            : await this.blocks.listRelatedUserIds(user.id, tx);
      if (
        excluded.includes(target.ownerId) ||
        (target.parentAuthorId && excluded.includes(target.parentAuthorId))
      ) {
        throw new AppError('Report target not found', 404);
      }
      if (target.eventId) {
        const { organizerId, ageRestriction, eventHidden } = target;
        if (
          !organizerId ||
          !ageRestriction ||
          !canViewEventContent(
            { organizerId, ageRestriction, isHiddenByAdmin: eventHidden },
            {
              user: account,
              access: this.access,
              blockerIds: await this.blocks.listBlockerIds(user.id, tx),
              now
            }
          ) ||
          (target.eventStatus === 'CANCELLED' &&
            organizerId !== user.id &&
            !(await this.store.participates(target.eventId, user.id, tx)))
        ) {
          throw new AppError('Report target not found', 404);
        }
      }
      if (await this.store.hasOpenReport(user.id, data.objectType, data.objectId, tx)) {
        throw new AppError('An active report already exists', 409);
      }
      if ((await this.store.countRecent(user.id, new Date(now.getTime() - 3_600_000), tx)) >= 10) {
        throw new AppError('Report submission limit exceeded', 429);
      }
      return this.store.create(
        {
          ...data,
          reporterId: user.id,
          text: data.text ?? '',
          targetDigest: targetDigest(target.content)
        },
        tx
      );
    });
  }

  async list(admin: AuthUser, limit: number, status?: ReportStatus, cursor?: string) {
    const rows = await this.unitOfWork.run(async (tx) => {
      await requireCurrentAdmin(this.users, admin, tx);
      return this.store.list(limit + 1, status, cursor, tx);
    });
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
  }

  inspect(admin: AuthUser, id: string, ip: string | null) {
    return this.unitOfWork.run(async (tx) => {
      await requireCurrentAdmin(this.users, admin, tx);
      const report = await this.store.find(id, tx);
      if (!report) throw new AppError('Report not found', 404);
      const target = await this.store.target(report.objectType, report.objectId, tx);
      await this.audit.log(
        {
          actorId: admin.id,
          action: 'REPORT_TARGET_VIEWED',
          targetType: 'REPORT',
          targetId: id,
          ip
        },
        tx
      );
      return {
        report,
        contentChanged:
          !target || !report.targetDigest
            ? null
            : report.targetDigest !== targetDigest(target.content),
        target: target
          ? {
              id: target.id,
              ownerId: target.ownerId,
              eventId: target.eventId,
              eventSlug: target.eventSlug,
              content: target.content
            }
          : null
      };
    });
  }

  transition(
    admin: AuthUser,
    id: string,
    status: Exclude<ReportStatus, 'NEW'>,
    notes: string | null,
    ip: string | null
  ) {
    return this.unitOfWork.run(async (tx) => {
      await requireCurrentAdmin(this.users, admin, tx);
      const report = await this.store.find(id, tx);
      if (!report) throw new AppError('Report not found', 404);
      return this.workflow.transition(report, status, admin.id, notes, ip, tx);
    });
  }

  takeOver(admin: AuthUser, id: string, reason: string, ip: string | null) {
    return this.unitOfWork.run(async (tx) => {
      await requireCurrentAdmin(this.users, admin, tx);
      const report = await this.store.find(id, tx);
      if (!report) throw new AppError('Report not found', 404);
      return this.workflow.takeOver(report, admin.id, reason, ip, tx);
    });
  }
}
