import type { Request, Response, NextFunction } from 'express';
import type { ZodType } from 'zod';
import type { RequestHandler } from 'express';
import type { z } from 'zod';

type Schemas = {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
};

type Validated<S extends Schemas> = {
  [K in keyof S]-?: S[K] extends ZodType ? z.output<S[K]> : never;
};

export const validate = (schemas: Schemas) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }

      if (schemas.query) {
        Object.defineProperty(req, 'query', {
          value: schemas.query.parse(req.query),
          writable: true,
          configurable: true,
          enumerable: true
        });
      }

      if (schemas.params) {
        req.params = schemas.params.parse(req.params) as typeof req.params;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

export function validateRequest<S extends Schemas>(
  schemas: S,
  handler: (req: Request, res: Response, data: Validated<S>) => void | Promise<void>
): RequestHandler {
  return (req, res, next) => {
    try {
      const parsed: Record<string, unknown> = {};
      if (schemas.body) parsed.body = schemas.body.parse(req.body);
      if (schemas.query) parsed.query = schemas.query.parse(req.query);
      if (schemas.params) parsed.params = schemas.params.parse(req.params);
      Promise.resolve(handler(req, res, parsed as Validated<S>)).catch(next);
    } catch (error) {
      next(error);
    }
  };
}
