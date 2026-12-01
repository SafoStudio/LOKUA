import express, { Router } from 'express';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../../../common/index.js';
import { validate } from '../../../../middlewares/index.js';
import { createRequestRateLimit } from '../../../../middlewares/request-rate-limit.js';
import type { RequestRateLimitFactory } from '../../../../middlewares/request-rate-limit.js';
import { imageContentTypes } from '../../application/image-media.service.js';
import type { ImageContentType, ImageMediaService } from '../../application/image-media.service.js';
import { createImageUploadCapacity } from './image-upload-capacity.js';

const uploadQuery = z.strictObject({ scope: z.enum(['PROFILE', 'EVENT']) });
const downloadParams = z.strictObject({
  token: z.string().min(1).max(512)
});
const imageUploadCapacity = createImageUploadCapacity();

export function createImageMediaRouter(
  requireAuth: RequestHandler,
  images: ImageMediaService,
  limit: number,
  rateLimit?: RequestRateLimitFactory
) {
  const router = Router();
  const uploadKey = (req: express.Request) => req.user?.id ?? 'unknown';
  const uploadLimit =
    rateLimit?.('image-upload', 10, 60_000, uploadKey) ??
    createRequestRateLimit({ limit: 10, windowMs: 60_000, key: uploadKey });
  const readBody = express.raw({ type: () => true, limit, inflate: false });
  const downloadLimit =
    rateLimit?.('image-download', 120, 60_000) ??
    createRequestRateLimit({ limit: 120, windowMs: 60_000 });
  router.post(
    '/images',
    requireAuth,
    uploadLimit,
    validate({ query: uploadQuery }),
    imageUploadCapacity,
    (req, res, next) => {
      if (!imageContentTypes.some((type) => req.is(type))) {
        return next(new AppError('Unsupported image media type', 415));
      }
      readBody(req, res, next);
    },
    async (req, res) => {
      const slot = res.locals.imageUploadSlot;
      slot.processing = true;
      try {
        if (!req.user) throw new AppError('Authentication required', 401);
        if (!Buffer.isBuffer(req.body)) throw new AppError('Image body is required', 400);
        const declared = imageContentTypes.find((type) => req.is(type)) as ImageContentType;
        const { scope } = uploadQuery.parse(req.query);
        res.set('Cache-Control', 'private, no-store');
        res.status(201).json({ data: await images.upload(req.user.id, scope, req.body, declared) });
      } finally {
        slot.release();
      }
    }
  );
  router.get(
    '/images/:token',
    downloadLimit,
    validate({ params: downloadParams }),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      res.set('Cross-Origin-Resource-Policy', 'cross-origin');
      const { token } = downloadParams.parse(req.params);
      res.redirect(302, await images.download(token));
    }
  );
  return router;
}
