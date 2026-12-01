import type { RequestHandler } from 'express';
import { Router } from 'express';
import { validate, validateRequest } from '../../../../middlewares/index.js';
import { createRequestRateLimit } from '../../../../middlewares/request-rate-limit.js';
import type { RequestRateLimitFactory } from '../../../../middlewares/request-rate-limit.js';
import type { GeolocationController } from './geolocation.controller.js';
import {
  createLocationSchema,
  getLocationParamsSchema,
  getLocationQuerySchema,
  searchNearbyQuerySchema,
  searchBBoxQuerySchema,
  geocodeAddressSchema,
  reverseGeocodeSchema
} from './geolocation.schema.js';

export function createGeolocationRouter(
  controller: GeolocationController,
  requireAuth: RequestHandler,
  rateLimit?: RequestRateLimitFactory
): Router {
  const router = Router();
  const geocodeLimit =
    rateLimit?.('geocoding', 30, 60_000) ?? createRequestRateLimit({ limit: 30, windowMs: 60_000 });

  router.post(
    '/locations',
    requireAuth,
    validate({ body: createLocationSchema }),
    controller.create
  );

  router.get(
    '/locations/nearby',
    validateRequest({ query: searchNearbyQuerySchema }, (req, res, { query }) =>
      controller.nearby(req, res, query)
    )
  );

  router.get(
    '/locations/bbox',
    validateRequest({ query: searchBBoxQuerySchema }, (req, res, { query }) =>
      controller.inBBox(req, res, query)
    )
  );

  router.get(
    '/locations/:id',
    validate({ params: getLocationParamsSchema, query: getLocationQuerySchema }),
    (req, res, next) => (req.query.precision === 'EXACT' ? requireAuth(req, res, next) : next()),
    controller.getById
  );

  router.post(
    '/geocode',
    geocodeLimit,
    validate({ body: geocodeAddressSchema }),
    controller.geocode
  );

  router.post(
    '/reverse-geocode',
    geocodeLimit,
    validate({ body: reverseGeocodeSchema }),
    controller.reverse
  );

  return router;
}
