import type { RequestHandler } from 'express';
import { AppError } from '../../../../common/index.js';

// Provisional per-process bound: two decoders, no waiting queue.
export function createImageUploadCapacity(max = 2): RequestHandler {
  let active = 0;
  return (_req, res, next) => {
    if (active >= max) {
      res.set('Retry-After', '1');
      return next(new AppError('Image processing capacity is exhausted', 503));
    }
    active++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      active--;
    };
    res.locals.imageUploadSlot = { processing: false, release };
    const releaseIdle = () => {
      if (!res.locals.imageUploadSlot.processing) release();
    };
    res.once('finish', releaseIdle);
    res.once('close', releaseIdle);
    next();
  };
}
