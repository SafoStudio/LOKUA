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
  // Lock account pairs in UUID order so administrators can moderate each other without deadlocks.
  if (targetUserId && targetUserId.toLowerCase() < session.id.toLowerCase()) {
    await users.findById(targetUserId, tx, true);
  }
  const account = await findCurrentAccountForUpdate(users, session, tx);
  if (!account || account.role !== 'ADMIN') {
    throw new AppError('Current administrator access is required', 403);
  }
}
