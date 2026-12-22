import { Router } from 'express';
import type { RequestHandler } from 'express';
import { validate, validateRequest } from '../../../../middlewares/index.js';
import { createRequestRateLimit } from '../../../../middlewares/request-rate-limit.js';
import type { RequestRateLimitFactory } from '../../../../middlewares/request-rate-limit.js';
import { createEventSchema } from './create-event.schema.js';
import type { EventsController } from './events.controller.js';
import type { DiscussionController } from './discussion.controller.js';
import type { EventReviewController } from './event-review.controller.js';
import {
  createReviewSchema,
  editReviewSchema,
  pinReviewSchema,
  replyToReviewSchema,
  reviewPageSchema,
  reviewParamsSchema
} from './event-review.schema.js';
import {
  commentParamsSchema,
  createCommentSchema,
  discussionQuerySchema,
  editCommentSchema
} from './discussion.schema.js';
import { myEventsQuerySchema } from './my-events.schema.js';
import {
  getEventsQuerySchema,
  getEventsMapQuerySchema,
  getEventByIdParamsSchema,
  getEventByReferenceParamsSchema
} from './get-events.schema.js';

import { cancelEventSchema, updateEventSchema } from './manage-event.schema.js';

import {
  participationBodySchema,
  participationPageSchema,
  participationParamsSchema,
  participationReasonSchema,
  rejectApplicationBodySchema
} from './participation.schema.js';

interface EventsRouterDependencies {
  requireAuth: RequestHandler;
  optionalAuth: RequestHandler;
  controller: EventsController;
  discussion: DiscussionController;
  reviews: EventReviewController;
  rateLimit?: RequestRateLimitFactory;
}

export function createEventsRouter({
  requireAuth,
  optionalAuth,
  controller,
  discussion,
  reviews,
  rateLimit
}: EventsRouterDependencies) {
  const router = Router();
  const participationLimit =
    rateLimit?.(
      'event-participation',
      30,
      60 * 60_000,
      (req) => req.user?.id ?? 'unauthenticated'
    ) ??
    createRequestRateLimit({
      limit: 30,
      windowMs: 60 * 60_000,
      key: (req) => req.user?.id ?? 'unauthenticated'
    });

  router.get(
    '/',
    optionalAuth,
    validateRequest({ query: getEventsQuerySchema }, (req, res, { query }) =>
      controller.getAll(req, res, query)
    )
  );
  router.get(
    '/map',
    optionalAuth,
    validateRequest({ query: getEventsMapQuerySchema }, (req, res, { query }) =>
      controller.getMap(req, res, query)
    )
  );
  router.get(
    '/me',
    requireAuth,
    validateRequest({ query: myEventsQuerySchema }, (req, res, { query }) =>
      controller.getMine(req, res, query)
    )
  );

  router.get(
    '/:id',
    optionalAuth,
    validate({ params: getEventByReferenceParamsSchema }),
    controller.getById
  );

  router.post('/', requireAuth, validate({ body: createEventSchema }), controller.create);

  const validateId = validate({ params: getEventByIdParamsSchema });
  router.get(
    '/:id/reviews',
    optionalAuth,
    validateRequest(
      { params: getEventByIdParamsSchema, query: reviewPageSchema },
      (req, res, { query }) => reviews.listForEvent(req, res, query)
    )
  );
  router.post(
    '/:id/reviews',
    requireAuth,
    validate({ params: getEventByIdParamsSchema, body: createReviewSchema }),
    reviews.create
  );
  router.post(
    '/:id/reviews/:reviewId/reply',
    requireAuth,
    validate({ params: reviewParamsSchema, body: replyToReviewSchema }),
    reviews.reply
  );
  router.patch(
    '/:id/reviews/:reviewId',
    requireAuth,
    validate({ params: reviewParamsSchema, body: editReviewSchema }),
    reviews.edit
  );
  router.put(
    '/:id/reviews/:reviewId/pin',
    requireAuth,
    validate({ params: reviewParamsSchema, body: pinReviewSchema }),
    reviews.pin
  );
  router.get(
    '/:id/comments',
    optionalAuth,
    validateRequest(
      { params: getEventByIdParamsSchema, query: discussionQuerySchema },
      (req, res, { query }) => discussion.list(req, res, query)
    )
  );
  router.post(
    '/:id/comments',
    requireAuth,
    validate({ params: getEventByIdParamsSchema, body: createCommentSchema }),
    discussion.create
  );
  router.patch(
    '/:id/comments/:commentId',
    requireAuth,
    validate({ params: commentParamsSchema, body: editCommentSchema }),
    discussion.edit
  );
  router.delete(
    '/:id/comments/:commentId',
    requireAuth,
    validate({ params: commentParamsSchema }),
    discussion.remove
  );
  router.patch(
    '/:id',
    requireAuth,
    validate({ params: getEventByIdParamsSchema, body: updateEventSchema }),
    controller.update
  );
  router.post(
    '/:id/participations',
    requireAuth,
    participationLimit,
    validate({ params: getEventByIdParamsSchema, body: participationBodySchema }),
    controller.join
  );
  const validateParticipation = validate({ params: participationParamsSchema });
  const validateReason = validate({
    params: participationParamsSchema,
    body: participationReasonSchema
  });
  router.get(
    '/:id/applications',
    requireAuth,
    validateRequest(
      { params: getEventByIdParamsSchema, query: participationPageSchema },
      (req, res, { query }) => controller.listApplications(req, res, query)
    )
  );
  router.post(
    '/:id/applications/:participationId/approve',
    requireAuth,
    validateParticipation,
    controller.approveApplication
  );
  router.post(
    '/:id/applications/:participationId/reject',
    requireAuth,
    validate({ params: participationParamsSchema, body: rejectApplicationBodySchema }),
    controller.rejectApplication
  );
  router.get(
    '/:id/participants',
    requireAuth,
    validateRequest(
      { params: getEventByIdParamsSchema, query: participationPageSchema },
      (req, res, { query }) => controller.listParticipants(req, res, query)
    )
  );
  router.delete(
    '/:id/participants/:participationId',
    requireAuth,
    validateReason,
    controller.removeParticipant
  );
  router.delete('/:id/participations/me', requireAuth, validateId, controller.cancelParticipation);
  router.post('/:id/publish', requireAuth, validateId, controller.publish);
  router.post(
    '/:id/cancel',
    requireAuth,
    validate({ params: getEventByIdParamsSchema, body: cancelEventSchema }),
    controller.cancel
  );
  router.delete('/:id', requireAuth, validateId, controller.remove);
  router.post('/:id/duplicate', requireAuth, validateId, controller.duplicate);

  return router;
}
