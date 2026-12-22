import { Router } from 'express';
import type { Request, RequestHandler } from 'express';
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

function recipientId(req: Request): string {
  if (!req.user) throw new AppError('Authentication required', 401);
  return req.user.id;
}

export function createNotificationsRouter(requireAuth: RequestHandler, store: NotificationReader) {
  const router = Router();
  router.use(requireAuth, (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  router.get(
    '/',
    validateRequest({ query: pageSchema }, async (req, res, { query }) => {
      const userId = recipientId(req);
      const { limit, cursor } = query;
      const [rows, unreadCount] = await Promise.all([
        store.list(userId, limit + 1, cursor),
        store.countUnread(userId)
      ]);
      const page = rows.slice(0, limit);
      const nextCursor = rows.length > limit ? (page.at(-1)?.id ?? null) : null;
      res.json({
        data: page.map(
          ({ id, type, targetType, targetId, eventSlug, title, message, isRead, createdAt }) => ({
            id,
            type,
            targetType,
            targetId,
            eventSlug,
            title,
            message,
            isRead,
            createdAt
          })
        ),
        unreadCount,
        pagination: { nextCursor, hasMore: nextCursor !== null }
      });
    })
  );

  router.get('/preferences', async (req, res) => {
    const preferences = await store.getPreferences(recipientId(req));
    if (!preferences) throw new AppError('User not found', 404);
    res.json({ data: preferences });
  });

  router.patch(
    '/preferences',
    validateRequest({ body: preferenceSchema }, async (req, res, { body }) => {
      const { emailEnabled } = body;
      const preferences = await store.setPreferences(recipientId(req), emailEnabled);
      if (!preferences) throw new AppError('User not found', 404);
      res.json({ data: preferences });
    })
  );

  router.patch(
    '/:id/read',
    validateRequest({ params: notificationParams }, async (req, res, { params }) => {
      const { id } = params;
      if (!(await store.markRead(recipientId(req), id)))
        throw new AppError('Notification not found', 404);
      res.status(204).end();
    })
  );

  return router;
}
