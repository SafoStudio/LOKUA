import { Router, json } from 'express';
import { z } from 'zod';
import type { Logger } from 'pino';
import { createRequestRateLimit } from './request-rate-limit.js';

const report = z.strictObject({
  kind: z.enum(['runtime', 'unhandled-rejection', 'api-failure', 'network-failure']),
  requestId: z.uuid().optional(),
  status: z.number().int().min(400).max(599).optional()
});

export function createBrowserDiagnosticsRouter(logger: Logger) {
  const router = Router();
  router.post(
    '/browser',
    createRequestRateLimit({ limit: 20, windowMs: 60_000 }),
    json({ limit: '1kb' }),
    (req, res) => {
      const parsed = report.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).end();
        return;
      }
      logger.warn({ browserDiagnostic: parsed.data, requestId: req.id }, 'Browser diagnostic');
      res.set('Cache-Control', 'no-store').status(204).end();
    }
  );
  return router;
}
