import type { TransactionContext } from '../../../../common/index.js';
import type { AuthUser } from '../../domain/models/auth-user.js';
import type { AuthUserProvider } from '../ports/auth-user.provider.js';

export async function findCurrentAccountForUpdate(
  users: Pick<AuthUserProvider, 'findById'>,
  session: AuthUser,
  tx: TransactionContext
): Promise<AuthUser | null> {
  const account = await users.findById(session.id, tx, true);
  return account?.status === 'ACTIVE' && account.sessionVersion === session.sessionVersion
    ? account
    : null;
}
