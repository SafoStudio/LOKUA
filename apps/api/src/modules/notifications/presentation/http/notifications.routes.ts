import { Router } from 'express';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../../../common/index.js';
import { validateRequest } from '../../../../middlewares/index.js';
import type { NotificationReader } from '../../application/index.js';

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.uuid().optional()
});
const preferenceSchema = z.strictObject({ emailEnabled: z.boolean() });
const notificationParams = z.object({ id: z.uuid() });

export function createNotificationsRouter(requireAuth: RequestHandler, store: NotificationReader) {
  const router = Router();
  router.use(requireAuth, (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  router.get(
    '/',
    validateRequest({ query: pageSchema }, async (req, res, { query }) => {
      if (!req.user) throw new AppError('Authentication required', 401);
      const { limit, cursor } = query;
      const [rows, unreadCount] = await Promise.all([
        store.list(req.user.id, limit + 1, cursor),
        store.countUnread(req.user.id)
      ]);
      const page = rows.slice(0, limit);
      const nextCursor = rows.length > limit ? (page.at(-1)?.id ?? null) : null;
      res.json({
        data: page.map(({ id, type, targetType, targetId, title, message, isRead, createdAt }) => ({
          id,
          type,
          targetType,
          targetId,
          title,
          message,
          isRead,
          createdAt
        })),
        unreadCount,
        pagination: { nextCursor, hasMore: nextCursor !== null }
      });
    })
  );

  router.get('/preferences', async (req, res) => {
    if (!req.user) throw new AppError('Authentication required', 401);
    const preferences = await store.getPreferences(req.user.id);
    if (!preferences) throw new AppError('User not found', 404);
    res.json({ data: preferences });
  });

  router.patch(
    '/preferences',
    validateRequest({ body: preferenceSchema }, async (req, res, { body }) => {
      if (!req.user) throw new AppError('Authentication required', 401);
      const { emailEnabled } = body;
      await store.setPreferences(req.user.id, emailEnabled);
      res.json({ data: { emailEnabled } });
    })
  );

  router.patch(
    '/:id/read',
    validateRequest({ params: notificationParams }, async (req, res, { params }) => {
      if (!req.user) throw new AppError('Authentication required', 401);
      const { id } = params;
      if (!(await store.markRead(req.user.id, id)))
        throw new AppError('Notification not found', 404);
      res.status(204).end();
    })
  );

  return router;
}
