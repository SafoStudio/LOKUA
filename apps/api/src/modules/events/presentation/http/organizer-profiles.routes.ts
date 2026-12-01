import { Router } from 'express';
import type { RequestHandler } from 'express';
import { validate, validateRequest } from '../../../../middlewares/index.js';
import type { EventReviewController } from './event-review.controller.js';
import { organizerProfileParamsSchema, reviewPageSchema } from './event-review.schema.js';

export function createOrganizerProfilesRouter(
  optionalAuth: RequestHandler,
  reviews: EventReviewController
): Router {
  const router = Router();
  router.get(
    '/:id',
    optionalAuth,
    validate({ params: organizerProfileParamsSchema }),
    reviews.profile
  );
  router.get(
    '/:id/reviews',
    optionalAuth,
    validateRequest(
      { params: organizerProfileParamsSchema, query: reviewPageSchema },
      (req, res, { query }) => reviews.listForOrganizer(req, res, query)
    )
  );
  router.get(
    '/:id/events',
    optionalAuth,
    validateRequest(
      { params: organizerProfileParamsSchema, query: reviewPageSchema },
      (req, res, { query }) => reviews.listOrganizerHistory(req, res, query)
    )
  );
  return router;
}
