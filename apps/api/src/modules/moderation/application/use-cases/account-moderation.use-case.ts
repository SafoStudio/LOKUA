import { AppError } from '../../../../common/index.js';
import type { UnitOfWork } from '../../../../common/index.js';
import type { AuthUser, AuthUserProvider } from '../../../users/index.js';
import type { ModerationStorePort, AuditLogger } from '../index.js';
import { requireCurrentAdmin } from '../current-admin.js';
import type { NotificationPublisher } from '../../../notifications/index.js';
import type { AccountStatus } from '../../domain/index.js';

export class AccountModerationUseCase {
  constructor(
    private readonly store: ModerationStorePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLogger,
    private readonly users: AuthUserProvider,
    private readonly notifications: NotificationPublisher,
    private readonly clock: () => Date
  ) {}

  account(
    admin: AuthUser,
    id: string,
    status: AccountStatus,
    blockedUntil: Date | null,
    reason: string,
    ip: string | null
  ) {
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
      for (const { id, blockedUntil } of users) {
        await this.store.setAccount(id, 'ACTIVE', null, tx);
        await this.audit.log(
          {
            actorId: null,
            action: 'USER_BLOCK_EXPIRED',
            targetType: 'USER',
            targetId: id,
            beforeState: { status: 'BLOCKED_TEMPORARY', blockedUntil },
            afterState: { status: 'ACTIVE', blockedUntil: null }
          },
          tx
        );
      }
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
