import type { UnitOfWork } from '../../../../common/index.js';
import type { AuditLogger } from '../ports/audit-logger.js';
import type { AuthUser, User, UserProvider } from '../../../users/index.js';
import { AppError } from '../../../../common/index.js';
import { requireCurrentAdmin } from '../current-admin.js';

export interface ChangeUserBirthDateCommand {
  actor: AuthUser;
  targetUserId: string;
  birthDate: Date;
  reason: string;
  ip: string | null;
}

export class ChangeUserBirthDateUseCase {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly users: UserProvider,
    private readonly audit: AuditLogger,
    private readonly clock: () => Date = () => new Date()
  ) {}

  async execute(command: ChangeUserBirthDateCommand): Promise<User> {
    if (
      !Number.isFinite(command.birthDate.getTime()) ||
      command.birthDate.getUTCFullYear() < 1 ||
      command.birthDate.toISOString().slice(0, 10) > this.clock().toISOString().slice(0, 10)
    ) {
      throw new AppError('Birth date must be a valid date no later than today', 400);
    }
    return this.unitOfWork.run(async (tx) => {
      await requireCurrentAdmin(this.users, command.actor, tx, command.targetUserId);
      const target = await this.users.findById(command.targetUserId, tx, true);
      if (!target) throw new AppError('User not found', 404);

      const updated = await this.users.setBirthDate(command.targetUserId, command.birthDate, tx);

      await this.audit.log(
        {
          actorId: command.actor.id,
          action: 'USER_BIRTH_DATE_CHANGED',
          targetType: 'USER',
          targetId: command.targetUserId,
          beforeState: {
            birthDate: target.birthDate ? target.birthDate.toISOString().slice(0, 10) : null
          },
          afterState: {
            birthDate: command.birthDate.toISOString().slice(0, 10)
          },
          reason: command.reason,
          ip: command.ip
        },
        tx
      );

      return updated;
    });
  }
}
