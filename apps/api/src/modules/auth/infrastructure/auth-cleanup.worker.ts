import { startBatchWorker } from '../../../common/start-batch-worker.js';
import type { PasskeyChallengeRepository } from '../application/ports/passkey-challenge.repository.js';
import type { AuthCleanupStore } from './persistence/adapters/auth-cleanup.store.js';

export function startAuthCleanupWorker(
  challenges: Pick<PasskeyChallengeRepository, 'deleteExpiredBatch'>,
  cleanup: AuthCleanupStore
) {
  return startBatchWorker(
    async () => {
      const challengesDeleted = await challenges.deleteExpiredBatch(500);
      const tokensDeleted = await cleanup.deleteExpiredBatch(500);
      return challengesDeleted || tokensDeleted;
    },
    60_000,
    'Expired auth token cleanup failed'
  );
}
