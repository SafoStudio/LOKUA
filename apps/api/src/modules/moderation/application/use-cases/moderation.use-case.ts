import { AppError } from '../../../../common/index.js';
import type { TransactionContext, UnitOfWork } from '../../../../common/index.js';
import type { NotificationPublisher } from '../../../notifications/index.js';
import type {
  AccessService,
  AuthUser,
  AuthUserProvider,
  UserBlockProvider
} from '../../../users/index.js';
import type {
  AccountStatus,
  ContentType,
  ModerationReport,
  ReportObjectType,
  ReportStatus
} from '../../domain/index.js';
import type { ModerationStorePort } from '../ports/moderation-store.js';
import type { AuditLogger } from '../ports/audit-logger.js';
import { requireCurrentAdmin } from '../current-admin.js';

export class ModerationUseCase {
  constructor(
    private readonly store: ModerationStorePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLogger,
    private readonly access: AccessService,
    private readonly users: AuthUserProvider,
    private readonly blocks: UserBlockProvider,
    private readonly notifications: NotificationPublisher,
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
      const blockedIds = await this.blocks.listRelatedUserIds(user.id, tx);
      if (
        !target?.visible ||
        target.eventHidden ||
        target.eventStatus === 'DRAFT' ||
        blockedIds.includes(target.ownerId)
      ) {
        throw new AppError('Report target not found', 404);
      }
      if (target.eventId && target.organizerId !== user.id) {
        if (
          (target.organizerId && blockedIds.includes(target.organizerId)) ||
          !target.ageRestriction ||
          !this.access.canViewEvent(account, target.ageRestriction, now) ||
          (target.eventStatus === 'CANCELLED' &&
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
      return this.store.create({ ...data, reporterId: user.id, text: data.text ?? '' }, tx);
    });
  }

  async list(limit: number, status?: ReportStatus, cursor?: string) {
    const rows = await this.store.list(limit + 1, status, cursor);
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
        target: target
          ? {
              id: target.id,
              ownerId: target.ownerId,
              eventId: target.eventId,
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
      const expected = status === 'IN_PROGRESS' ? 'NEW' : 'IN_PROGRESS';
      if (report.status !== expected)
        throw new AppError('Report status transition is not allowed', 409);
      return this.saveReportStatus(report, status, admin.id, notes, ip, tx);
    });
  }

  private async saveReportStatus(
    report: ModerationReport,
    status: Exclude<ReportStatus, 'NEW'>,
    actorId: string,
    notes: string | null,
    ip: string | null,
    tx: TransactionContext
  ) {
    const saved = await this.store.save(
      {
        ...report,
        status,
        assignedModeratorId: report.assignedModeratorId ?? actorId,
        resolutionNotes: notes
      },
      tx
    );
    await this.audit.log(
      {
        actorId,
        action: status === 'IN_PROGRESS' ? 'REPORT_STARTED' : 'REPORT_RESOLVED',
        targetType: 'REPORT',
        targetId: report.id,
        beforeState: { status: report.status },
        afterState: { status },
        reason: notes,
        ip
      },
      tx
    );
    return saved;
  }

  visibility(
    admin: AuthUser,
    type: ContentType,
    id: string,
    hidden: boolean,
    reason: string,
    ip: string | null,
    reportId?: string
  ) {
    return this.unitOfWork.run(async (tx) => {
      await requireCurrentAdmin(this.users, admin, tx);
      const report = reportId ? await this.store.find(reportId, tx) : null;
      if (reportId && (!report || report.objectType !== type || report.objectId !== id)) {
        throw new AppError('Report not found for this content', 404);
      }
      if (report && (!hidden || report.status === 'REJECTED')) {
        throw new AppError('Report cannot be resolved by this action', 409);
      }
      const target = await this.store.target(type, id, tx);
      if (!target?.eventId) throw new AppError('Content not found', 404);
      const previous = await this.store.visibility(type, id, target.eventId, hidden, tx);
      if (previous === undefined) throw new AppError('Content not found', 404);
      if (previous !== hidden) {
        await this.audit.log(
          {
            actorId: admin.id,
            action: hidden ? 'CONTENT_HIDDEN' : 'CONTENT_RESTORED',
            targetType: type,
            targetId: id,
            beforeState: { isHiddenByAdmin: previous },
            afterState: { isHiddenByAdmin: hidden },
            reason,
            ip
          },
          tx
        );
      }
      if (report && report.status !== 'RESOLVED') {
        await this.saveReportStatus(report, 'RESOLVED', admin.id, reason, ip, tx);
      }
      return { id, isHiddenByAdmin: hidden };
    });
  }

  account(
    admin: AuthUser,
    id: string,
    status: AccountStatus,
    blockedUntil: Date | null,
    reason: string,
    ip: string | null
  ) {
    if (id === admin.id)
      throw new AppError('Administrators cannot change their own account status', 403);
    return this.unitOfWork.run(async (tx) => {
      await requireCurrentAdmin(this.users, admin, tx, id);
      const previous = await this.store.account(id, tx);
      if (!previous) throw new AppError('User not found', 404);
      if (
        status === 'BLOCKED_TEMPORARY' &&
        (!blockedUntil || !Number.isFinite(blockedUntil.getTime()) || blockedUntil <= this.clock())
      ) {
        throw new AppError('The temporary block must end in the future', 422);
      }
      if (
        previous.status === status &&
        previous.blockedUntil?.getTime() === blockedUntil?.getTime()
      ) {
        return { id, status, blockedUntil };
      }
      const blocked =
        previous.status === 'BLOCKED_TEMPORARY' || previous.status === 'BLOCKED_PERMANENT';
      if (status === 'ACTIVE' ? !blocked : previous.status !== 'ACTIVE') {
        throw new AppError('Account status transition is not allowed', 409);
      }
      await this.store.setAccount(id, status, blockedUntil, tx);
      await this.audit.log(
        {
          actorId: admin.id,
          action: status === 'ACTIVE' ? 'USER_UNBLOCKED' : 'USER_BLOCKED',
          targetType: 'USER',
          targetId: id,
          beforeState: { status: previous.status, blockedUntil: previous.blockedUntil },
          afterState: { status, blockedUntil },
          reason,
          ip
        },
        tx
      );
      await this.notifications.publish(tx, {
        type: 'ACCOUNT_STATUS_CHANGED',
        targetType: 'USER',
        targetId: id,
        recipientId: id
      });
      return { id, status, blockedUntil };
    });
  }

  expireBlocks(): Promise<boolean> {
    const limit = 100;
    return this.unitOfWork.run(async (tx) => {
      const users = await this.store.expiredAccounts(this.clock(), limit, tx);
      for (const { id } of users) await this.store.setAccount(id, 'ACTIVE', null, tx);
      await this.notifications.publish(
        tx,
        ...users.map(({ id }) => ({
          type: 'ACCOUNT_STATUS_CHANGED' as const,
          targetType: 'USER' as const,
          targetId: id,
          recipientId: id
        }))
      );
      return users.length === limit;
    });
  }
}
