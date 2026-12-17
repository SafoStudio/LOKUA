import { AppError } from '../../../common/index.js';
import type { TransactionContext } from '../../../common/index.js';
import { findCurrentAccountForUpdate } from '../../users/index.js';
import type { AuthUser, AuthUserProvider } from '../../users/index.js';

export async function requireCurrentAdmin(
  users: Pick<AuthUserProvider, 'findById'>,
  session: AuthUser,
  tx: TransactionContext,
  targetUserId?: string
): Promise<void> {
  // A peer action always leaves the distinct, locked acting administrator active.
  if (targetUserId?.toLowerCase() === session.id.toLowerCase()) {
    throw new AppError('Administrators cannot moderate their own account', 403);
  }
  // Lock account pairs in UUID order so administrators can moderate each other without deadlocks.
  if (targetUserId && targetUserId.toLowerCase() < session.id.toLowerCase()) {
    await users.findById(targetUserId, tx, true);
  }
  const account = await findCurrentAccountForUpdate(users, session, tx);
  if (!account || account.role !== 'ADMIN') {
    throw new AppError('Current administrator access is required', 403);
  }
}
