import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createReadinessProbe } from '../../src/db/readiness.js';

describe('readiness', () => {
  it.each([true, false])(
    'reports dependency readiness %s independently of liveness',
    async (ready) => {
      const app = createApp({
        authRouter: express.Router(),
        eventsRouter: express.Router(),
        readiness: async () => ready
      });
      await request(app).get('/health').expect(200);
      const res = await request(app)
        .get('/ready')
        .expect(ready ? 200 : 503);
      expect(res.body).toEqual({ status: ready ? 'ok' : 'unavailable' });
    }
  );

  it('masks DB failure details', async () => {
    const probe = createReadinessProbe(async () => {
      throw new Error('postgres://private:secret@host/db');
    });
    const app = createApp({
      authRouter: express.Router(),
      eventsRouter: express.Router(),
      readiness: probe
    });
    const res = await request(app).get('/ready').expect(503);
    expect(res.text).not.toContain('secret');
  });

  it('bounds response time and does not accumulate probes after timeout', async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    const check = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    const probe = createReadinessProbe(check, 100);
    try {
      const first = probe();
      expect(probe()).toBe(first);
      await vi.advanceTimersByTimeAsync(100);
      expect(await first).toBe(false);
      expect(await probe()).toBe(false);
      expect(check).toHaveBeenCalledOnce();
      finish();
      await vi.advanceTimersByTimeAsync(0);
      const next = probe();
      await vi.advanceTimersByTimeAsync(0);
      expect(check).toHaveBeenCalledTimes(2);
      finish();
      expect(await next).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
