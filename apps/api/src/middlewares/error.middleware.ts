import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, logger } from '../common/index.js';
import { QueryFailedError } from 'typeorm';
import { ModerationUnavailable } from '../modules/moderation/application/services/moderation-circuit.js';
import { TextModerationError } from '../modules/moderation/application/text-moderation-error.js';

export const errorHandler = (err: Error, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  if (
    err instanceof QueryFailedError &&
    err.driverError?.constraint === 'uq_reports_active_target'
  ) {
    return res.status(409).json({ status: 'error', message: 'An active report already exists' });
  }
  if (err instanceof ModerationUnavailable)
    res.set('Retry-After', String(err.retryAfter)).set('Cache-Control', 'no-store');
  if (err instanceof TextModerationError) {
    return res.status(422).set('Cache-Control', 'no-store').json({
      status: 'error',
      code: err.code,
      message: err.message,
      details: err.violations
    });
  }
  if (
    err instanceof QueryFailedError &&
    err.driverError?.constraint === 'image_lifecycle_attachment'
  ) {
    return res
      .status(409)
      .json({ status: 'error', message: 'Image is no longer available; upload it again' });
  }
  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
      code: issue.code
    }));

    logger.warn({ issueCount: details.length }, 'Validation error');

    return res.status(400).json({
      status: 'error',
      message: 'Validation failed',
      details
    });
  }

  const parserErrors = {
    'entity.parse.failed': [400, 'Malformed JSON payload'],
    'entity.too.large': [413, 'Payload too large'],
    'charset.unsupported': [415, 'Unsupported request charset'],
    'encoding.unsupported': [415, 'Unsupported request encoding'],
    'request.aborted': [400, 'Request body interrupted'],
    'request.size.invalid': [400, 'Invalid request body size']
  } as const;
  const parserType = 'type' in err ? err.type : undefined;
  if (typeof parserType === 'string' && Object.hasOwn(parserErrors, parserType)) {
    const [statusCode, message] = parserErrors[parserType as keyof typeof parserErrors];
    logger.warn(
      { statusCode },
      parserType === 'entity.parse.failed' ? 'Malformed JSON request' : 'Request body rejected'
    );

    return res.status(statusCode).json({
      status: 'error',
      message
    });
  }

  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const message =
    err instanceof AppError && err.isOperational ? err.message : 'Internal server error';

  const log = _req.log ?? logger;
  if (statusCode >= 500) log.error({ err, statusCode }, 'Request error');
  else log.warn({ statusCode }, 'Request warning');

  res.status(statusCode).json({
    status: 'error',
    message
  });
};
