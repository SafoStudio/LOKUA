import { Router } from 'express';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/index.js';
import { validate } from '../../middlewares/index.js';
import { createRequestRateLimit } from '../../middlewares/request-rate-limit.js';
import type { CategoryProvider } from '../dictionaries/index.js';
import type { AccessService } from '../users/index.js';
import { generateEventDraft } from './ollama-event-draft.js';

const requestBody = z.strictObject({ text: z.string().trim().min(1).max(2000) });

interface AssistantDependencies {
  requireAuth: RequestHandler;
  access: AccessService;
  categories: CategoryProvider;
  baseUrl: string;
}

export function createAssistantRouter({
  requireAuth,
  access,
  categories,
  baseUrl
}: AssistantDependencies) {
  const router = Router();
  const limit = createRequestRateLimit({
    limit: 10,
    windowMs: 60_000,
    key: (req) => req.user?.id ?? 'unauthenticated'
  });

  router.post(
    '/event-draft',
    requireAuth,
    limit,
    validate({ body: requestBody }),
    async (req, res) => {
      const user = req.user;
      if (!user || !access.canCreateEvent(user)) {
        throw new AppError('Event creation is unavailable for this account', 403);
      }

      const { text } = req.body as z.infer<typeof requestBody>;
      const activeCategories = await categories.listActive();
      const { categorySlug, when, where, ...fields } = await generateEventDraft(
        baseUrl,
        text,
        activeCategories.map(({ slug, name }) => ({ slug, name }))
      );
      const categoryId = activeCategories.find(({ slug }) => slug === categorySlug)?.id ?? null;
      const ageRestriction =
        fields.ageRestriction && access.canCreateEventWithRestriction(user, fields.ageRestriction)
          ? fields.ageRestriction
          : null;

      res.set('Cache-Control', 'no-store').json({
        data: { fields: { ...fields, categoryId, ageRestriction }, hints: { when, where } }
      });
    }
  );

  return router;
}
