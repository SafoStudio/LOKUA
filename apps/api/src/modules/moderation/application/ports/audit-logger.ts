import type { AuditAction, AuditTargetType } from '../../domain/index.js';
import type { TransactionContext } from '../../../../common/index.js';

export type AuditEntry = (
  | { actorId: string; action: Exclude<AuditAction, 'USER_BLOCK_EXPIRED'> }
  | { actorId: null; action: 'USER_BLOCK_EXPIRED' }
) & {
  targetType: AuditTargetType;
  targetId: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  reason?: string | null;
  ip?: string | null;
};

export interface AuditLogger {
  log(entry: AuditEntry, tx?: TransactionContext): Promise<void>;
}
