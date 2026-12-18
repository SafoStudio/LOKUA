import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../../src/middlewares/index.js';
import { TextModerationService } from '../../src/modules/moderation/application/services/text-moderation.service.js';

describe('Text moderation HTTP errors', () => {
  it('returns field/rule details without source text and prevents the write', async () => {
    const app = express();
    const moderation = new TextModerationService(
      { find: async () => null, save: async () => {}, reserveBudget: async () => async () => {} },
      { tryAcquire: async () => async () => {} },
      async () => [{ field: 'description', rule: 'THREATS' }]
    );
    let writes = 0;
    app.post('/content', async (_req, res) => {
      await moderation.assertAllowed('user', { description: 'Private source text' });
      writes++;
      res.status(201).end();
    });
    app.use(errorHandler);
    const response = await request(app).post('/content').expect(422);
    expect(response.body).toMatchObject({
      status: 'error',
      code: 'CONTENT_REJECTED',
      details: [{ field: 'description', rule: 'THREATS' }]
    });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(response.body)).not.toContain('Private source text');
    expect(writes).toBe(0);
  });
});
