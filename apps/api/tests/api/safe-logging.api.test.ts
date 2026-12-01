import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { QueryFailedError } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loggerOptions } from '../../src/common/logger.js';
import { env } from '../../src/config/env.js';

describe('HTTP error logging privacy', () => {
  it('removes secrets from real pino-http and global error-handler output while preserving correlation', async () => {
    let output = '';
    const log = pino(
      { ...loggerOptions, transport: undefined, level: 'trace' },
      {
        write: (chunk) => {
          output += chunk;
        }
      }
    );
    const secret = 'sensitive-fixture-value';
    const router = express.Router();
    router.post('/fixture', () => {
      throw new QueryFailedError(
        `SELECT '${secret}'`,
        [secret],
        Object.assign(new Error(secret), {
          code: '23505',
          detail: secret,
          constraint: 'UQ_aabbccddeeff0011',
          cause: { password: secret }
        })
      );
    });
    const app = createApp({ authRouter: router, eventsRouter: express.Router(), httpLogger: log });
    const response = await request(app)
      .post(`/api/v1/auth/fixture?token=${secret}`)
      .set('Origin', new URL(env.CLIENT_URL).origin)
      .set('Authorization', `Bearer ${secret}`)
      .set('Cookie', `refreshToken=${secret}`)
      .send({ email: `${secret}@example.com`, password: secret, token: secret })
      .expect(500);
    expect(output).not.toContain(secret);
    expect(output).not.toContain('SELECT');
    expect(output).toContain('23505');
    const entries = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(entries[0].req.id).toBeDefined();
    expect(entries[1].req.id).toBe(entries[0].req.id);
    expect(output).toContain('QueryFailedError');
    await request(app).get(`/api/v1/unknown/${secret}`).expect(404);
    expect(output).not.toContain(secret);
    expect(response.body).toEqual({ status: 'error', message: 'Internal server error' });
  });
});
