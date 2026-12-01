import { Router } from 'express';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/index.js';
import { validate } from '../../middlewares/index.js';
import { createRequestRateLimit } from '../../middlewares/request-rate-limit.js';
import type { CategoryProvider } from '../dictionaries/index.js';
import type { AccessService } from '../users/index.js';
import type { Request } from 'express';
import { generateEventDraft } from './ollama-event-draft.js';

const requestBody = z.strictObject({ text: z.string().trim().min(1).max(2000) });
const maxConcurrentGenerations = 2;

type EventDraftGenerator = typeof generateEventDraft;
type RateLimitFactory = (
  scope: string,
  limit: number,
  windowMs: number,
  key?: (request: Request) => string
) => RequestHandler;

interface AssistantDependencies {
  requireAuth: RequestHandler;
  access: AccessService;
  categories: CategoryProvider;
  baseUrl: string;
  generateDraft?: EventDraftGenerator;
  rateLimit?: RateLimitFactory;
}

export function createAssistantRouter({
  requireAuth,
  access,
  categories,
  baseUrl,
  generateDraft = generateEventDraft,
  rateLimit
}: AssistantDependencies) {
  const router = Router();
  let activeGenerations = 0;
  const limit =
    rateLimit?.('assistant-event-draft', 10, 60_000, (req) => req.user?.id ?? 'unknown') ??
    createRequestRateLimit({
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
      if (activeGenerations >= maxConcurrentGenerations) {
        throw new AppError('Event assistant is busy. Try again shortly', 503);
      }

      const { text } = req.body as z.infer<typeof requestBody>;
      activeGenerations++;
      let activeCategories: Awaited<ReturnType<CategoryProvider['listActive']>>;
      let generated: Awaited<ReturnType<EventDraftGenerator>>;
      try {
        activeCategories = await categories.listActive();
        generated = await generateDraft(
          baseUrl,
          text,
          activeCategories
            .slice(0, 30)
            .map(({ slug, name }) => ({ slug: slug.slice(0, 80), name: name.slice(0, 80) }))
        );
      } finally {
        activeGenerations--;
      }
      const { categorySlug, when, where, ...fields } = generated;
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
