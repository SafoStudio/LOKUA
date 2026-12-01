import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createImageMediaRouter } from '../../../src/modules/storage/presentation/http/image-media.routes.js';
import { ImageMediaService } from '../../../src/modules/storage/application/image-media.service.js';
import { errorHandler } from '../../../src/middlewares/error.middleware.js';
import type { AuthUser } from '../../../src/modules/users/index.js';

function setup(decode = vi.fn<() => Promise<Buffer>>(async () => Buffer.from('webp'))) {
  const images = new ImageMediaService(
    {
      upload: vi.fn(),
      delete: vi.fn(),
      getSignedDownloadUrl: vi.fn(),
      getSignedUploadUrl: vi.fn()
    },
    decode,
    'http://localhost',
    'a'.repeat(32),
    async () => false
  );
  const app = express();
  app.use(
    createImageMediaRouter(
      (req, _res, next) => {
        req.user = {
          id: '29d4006e-5130-4f7e-8530-c40c075b5d81',
          onboardingCompleted: false
        } as AuthUser;
        next();
      },
      images,
      1024
    )
  );
  app.use(errorHandler);
  const upload = () =>
    request(app)
      .post('/images?scope=EVENT')
      .set('Content-Type', 'image/png')
      .send(Buffer.from('image'));
  return { upload, decode };
}

describe('upload admission', () => {
  it('limits an onboarding user before decoding the eleventh image', async () => {
    const { upload, decode } = setup();
    for (let i = 0; i < 10; i++) await upload().expect(201);
    await upload().expect(429);
    expect(decode).toHaveBeenCalledTimes(10);
  });

  it('rejects concurrent overflow before decoding, and releases capacity after an error', async () => {
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    let count = 0;
    const decode = vi.fn(async (): Promise<Buffer> => {
      if (++count === 2) started();
      await gate;
      throw new Error('decoder failure');
    });
    const { upload } = setup(decode);
    const first = upload().then((res) => res.status);
    const second = upload().then((res) => res.status);
    await entered;
    try {
      await upload().expect(503);
      expect(decode).toHaveBeenCalledTimes(2);
    } finally {
      release();
    }
    expect(await Promise.all([first, second])).toEqual([500, 500]);
    decode.mockImplementation(async () => Buffer.from('webp'));
    await upload().expect(201);
  });
});
