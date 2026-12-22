import { GeocodingBusyError } from '../../domain/errors.js';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Router } from 'express';
import { validate, validateRequest } from '../../../../middlewares/index.js';
import { createRequestRateLimit } from '../../../../middlewares/request-rate-limit.js';
import type { RequestRateLimitFactory } from '../../../../middlewares/request-rate-limit.js';
import type { GeolocationController } from './geolocation.controller.js';
import {
  catalogQuerySchema,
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
  const throttle: RequestRateLimitFactory =
    rateLimit ??
    ((_scope, limit, windowMs, key) => createRequestRateLimit({ limit, windowMs, key }));
  const geocodeLimit = throttle('geocoding', 30, 60_000);
  const publicLimit = throttle('geo-public', 120, 60_000);
  const exactLimit = throttle('geo-exact', 60, 60_000, (req) => req.user!.id);

  router.post(
    '/locations',
    requireAuth,
    throttle('geo-create', 10, 60_000, (req) => req.user!.id),
    validate({ body: createLocationSchema }),
    controller.create
  );

  router.get(
    '/locations/nearby',
    throttle('geo-nearby', 60, 60_000),
    validateRequest({ query: searchNearbyQuerySchema }, (req, res, { query }) =>
      controller.nearby(req, res, query)
    )
  );

  router.get(
    '/locations/bbox',
    throttle('geo-bbox', 60, 60_000),
    validateRequest({ query: searchBBoxQuerySchema }, (req, res, { query }) =>
      controller.inBBox(req, res, query)
    )
  );

  router.get(
    '/locations/suggestions',
    requireAuth,
    publicLimit,
    validateRequest({ query: catalogQuerySchema }, (_req, res, { query }) =>
      controller.suggestions(res, query.q, query.cityId)
    )
  );
  router.get(
    '/locations/:id',
    validate({ params: getLocationParamsSchema, query: getLocationQuerySchema }),
    (req, res, next) => (req.query.precision === 'EXACT' ? requireAuth(req, res, next) : next()),
    (req, res, next) =>
      (req.query.precision === 'EXACT' ? exactLimit : publicLimit)(req, res, next),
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

  const retryHeader: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof GeocodingBusyError) res.set('Retry-After', String(error.retryAfter));
    next(error);
  };
  router.use(retryHeader);
  return router;
}
