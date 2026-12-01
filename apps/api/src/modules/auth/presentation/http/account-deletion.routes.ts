import { Router } from 'express';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../../../common/index.js';
import { validate } from '../../../../middlewares/index.js';
import { clearAuthCookies } from './cookies.js';
import type { AccountRecoveryLinkProvider } from '../../application/index.js';

export interface AccountDeletion {
  request(userId: string, sessionVersion: string | null): Promise<Date>;
  restore(userId: string, requestedAt: Date): Promise<void>;
}

const restoreBody = z.strictObject({ token: z.string().min(1).max(2048) });

export function createAccountDeletionRouter(
  requireAuth: RequestHandler,
  accounts: AccountDeletion,
  recoveryLinks: AccountRecoveryLinkProvider,
  proof: {
    authorize: RequestHandler;
    requestCode: RequestHandler;
    limitCode: RequestHandler;
    limitProof: RequestHandler;
    limitRestore: RequestHandler;
  }
) {
  const router = Router();

  router.post('/account/deletion-code', requireAuth, proof.limitCode, proof.requestCode);
  router.delete('/account', requireAuth, proof.limitProof, proof.authorize, async (req, res) => {
    if (!req.user) throw new AppError('Потрібна авторизація', 401);
    const recoverUntil = await accounts.request(req.user.id, req.user.sessionVersion ?? null);
    clearAuthCookies(res);
    res.set('Cache-Control', 'no-store').status(202).json({ data: { recoverUntil } });
  });

  router.post(
    '/account/restore',
    proof.limitRestore,
    validate({ body: restoreBody }),
    async (req, res) => {
      const { token } = req.body as z.infer<typeof restoreBody>;
      const claims = await recoveryLinks.verifyToken(token);
      if (!claims) throw new AppError('Посилання для відновлення недійсне або прострочене', 400);
      await accounts.restore(claims.userId, claims.requestedAt);
      res.set('Cache-Control', 'no-store').status(204).end();
    }
  );

  return router;
}
