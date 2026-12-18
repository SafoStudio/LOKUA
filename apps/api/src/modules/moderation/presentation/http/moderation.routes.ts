import { Router } from 'express';
import type { Request, RequestHandler } from 'express';
import type { ModerationReport } from '../../domain/index.js';
import { z } from 'zod';
import { AppError } from '../../../../common/index.js';
import { validateRequest } from '../../../../middlewares/index.js';
import type { ModerationUseCase } from '../../application/use-cases/moderation.use-case.js';
import { moderationIdParams as idParams, moderationText } from './admin-users.schema.js';

const contentType = z.enum(['EVENT', 'COMMENT', 'REVIEW']);
const reportStatus = z.enum(['NEW', 'IN_PROGRESS', 'RESOLVED', 'REJECTED']);
const contentParams = idParams.extend({ type: contentType });
const reportInput = z
  .strictObject({
    objectType: z.enum(['EVENT', 'COMMENT', 'REVIEW', 'PROFILE']),
    objectId: z.uuid(),
    reason: z.enum([
      'SPAM',
      'ABUSE',
      'UNSAFE_OR_ILLEGAL_EVENT',
      'FAKE_PROFILE',
      'INAPPROPRIATE_CONTENT',
      'OTHER'
    ]),
    text: moderationText.optional()
  })
  .refine((input) => input.reason !== 'OTHER' || input.text !== undefined, {
    path: ['text'],
    message: 'A description is required for the OTHER reason'
  });
const reportPage = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.uuid().optional(),
  status: reportStatus.optional()
});
const transition = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('IN_PROGRESS') }),
  z.strictObject({ status: z.enum(['RESOLVED', 'REJECTED']), notes: moderationText.optional() })
]);
const visibility = z.strictObject({
  isHiddenByAdmin: z.boolean(),
  reason: moderationText,
  reportId: z.uuid().optional()
});
const account = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('BLOCKED_TEMPORARY'),
    blockedUntil: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
    reason: moderationText
  }),
  z.strictObject({ status: z.enum(['ACTIVE', 'BLOCKED_PERMANENT']), reason: moderationText })
]);

function reportView(report: ModerationReport) {
  const { targetDigest: _digest, ...data } = report;
  return data;
}

function actor(req: Request) {
  if (!req.user) throw new AppError('Authentication required', 401);
  return req.user;
}

export function createReportsRouter(requireAuth: RequestHandler, moderation: ModerationUseCase) {
  const router = Router();
  router.post(
    '/',
    requireAuth,
    validateRequest({ body: reportInput }, async (req, res, { body }) => {
      const report = await moderation.reports.submit(actor(req), body);
      res
        .status(201)
        .json({ data: { id: report.id, status: report.status, createdAt: report.createdAt } });
    })
  );
  return router;
}

export function createAdminModerationRouter(moderation: ModerationUseCase) {
  const router = Router();
  router.get(
    '/reports',
    validateRequest({ query: reportPage }, async (req, res, { query }) => {
      const { items, nextCursor } = await moderation.reports.list(
        actor(req),
        query.limit,
        query.status,
        query.cursor
      );
      res.json({
        data: items.map(reportView),
        pagination: { nextCursor, hasMore: nextCursor !== null }
      });
    })
  );
  router.get(
    '/reports/:id',
    validateRequest({ params: idParams }, async (req, res, { params }) => {
      const { id } = params;
      const result = await moderation.reports.inspect(actor(req), id, req.ip ?? null);
      res.json({ data: { ...result, report: reportView(result.report) } });
    })
  );
  router.post(
    '/reports/:id/takeover',
    validateRequest(
      {
        params: idParams,
        body: z.strictObject({ reason: moderationText })
      },
      async (req, res, { params, body }) => {
        const report = await moderation.reports.takeOver(
          actor(req),
          params.id,
          body.reason,
          req.ip ?? null
        );
        res.json({ data: reportView(report) });
      }
    )
  );
  router.patch(
    '/reports/:id',
    validateRequest({ params: idParams, body: transition }, async (req, res, { params, body }) => {
      const report = await moderation.reports.transition(
        actor(req),
        params.id,
        body.status,
        'notes' in body ? (body.notes ?? null) : null,
        req.ip ?? null
      );
      res.json({ data: reportView(report) });
    })
  );
  router.patch(
    '/content/:type/:id/visibility',
    validateRequest(
      { params: contentParams, body: visibility },
      async (req, res, { params, body }) => {
        const result = await moderation.content.visibility(
          actor(req),
          params.type,
          params.id,
          body.isHiddenByAdmin,
          body.reason,
          req.ip ?? null,
          body.reportId
        );
        res.json({ data: result });
      }
    )
  );
  router.patch(
    '/users/:id/status',
    validateRequest({ params: idParams, body: account }, async (req, res, { params, body }) => {
      const result = await moderation.accounts.account(
        actor(req),
        params.id,
        body.status,
        'blockedUntil' in body ? body.blockedUntil : null,
        body.reason,
        req.ip ?? null
      );
      res.json({ data: result });
    })
  );
  return router;
}
