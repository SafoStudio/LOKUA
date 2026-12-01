import type { AuditAction, AuditTargetType } from '../../domain/index.js';
import type { TransactionContext } from '../../../../common/index.js';

export interface AuditEntry {
  actorId: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  reason?: string | null;
  ip?: string | null;
}

export interface AuditLogger {
  log(entry: AuditEntry, tx?: TransactionContext): Promise<void>;
}
