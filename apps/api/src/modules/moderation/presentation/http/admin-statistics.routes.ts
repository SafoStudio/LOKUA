import { Router } from 'express';
import type { RequestHandler } from 'express';
import type { UserRole } from '../../../users/index.js';
import { z } from 'zod';
import { validateRequest } from '../../../../middlewares/index.js';
import type { GetAdminStatisticsUseCase } from '../../application/use-cases/get-admin-statistics.use-case.js';

const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const statisticsQuery = z.object({ from: instant, to: instant });

export function createAdminStatisticsRouter(
  statistics: GetAdminStatisticsUseCase,
  requireAuth: RequestHandler,
  requireRole: (...roles: UserRole[]) => RequestHandler
) {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));
  router.get(
    '/statistics',
    validateRequest({ query: statisticsQuery }, async (_req, res, { query }) => {
      const { from, to } = query;
      const counts = await statistics.execute(from, to);
      res.set('Cache-Control', 'private, no-store');
      res.json({ data: { from, to, ...counts } });
    })
  );
  return router;
}
