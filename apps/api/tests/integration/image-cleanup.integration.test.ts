import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDataSource, clearAllTables } from './helpers/test-db.js';
import { ImageCleanupStore } from '../../src/modules/storage/infrastructure/image-cleanup.store.js';
import { UserEntity } from '../../src/modules/users/infrastructure/persistence/entities/user.entity.js';

describe('image lifecycle with PostgreSQL and isolated object-store fixtures', () => {
  const db = createTestDataSource();
  const now = Date.now();
  const grace = 24 * 60 * 60_000;
  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
    await db.query('TRUNCATE image_lifecycle');
  });
  const key = () => `images/${randomUUID()}/event/${randomUUID()}.webp`;
  const url = (value: string, origin = 'https://old-origin.example.com') =>
    `${origin}/api/v1/media/images/${Buffer.from(value).toString('base64url')}.${'a'.repeat(43)}`;
  async function user() {
    return db
      .getRepository(UserEntity)
      .save({ email: `${randomUUID()}@example.com`, name: 'Owner' });
  }
  function fixture(keys: string[], age = grace + 1) {
    const objects = keys.map((value) => ({ key: value, lastModified: new Date(now - age) }));
    const storage = {
      listImagePage: vi.fn(async (_cursor: string | undefined, limit: number) => ({
        objects: objects.slice(0, limit)
      })),
      delete: vi.fn(async (value: string) => {
        const index = objects.findIndex((entry) => entry.key === value);
        if (index >= 0) objects.splice(index, 1);
      })
    };
    const cleanup = (dryRun = false, batch = 100) =>
      new ImageCleanupStore(db, storage, dryRun, grace, batch, () => now);
    return { storage, cleanup };
  }

  it('honors grace, read-only dry-run and a bounded batch', async () => {
    const value = key();
    const fresh = fixture([value], grace - 1);
    await fresh.cleanup().processBatch();
    expect(fresh.storage.delete).not.toHaveBeenCalled();
    const old = fixture([value, key(), key()]);
    await old.cleanup(true, 2).processBatch();
    expect(old.storage.listImagePage).toHaveBeenCalledWith(undefined, 2);
    expect(old.storage.delete).not.toHaveBeenCalled();
    expect(await db.query('SELECT * FROM image_lifecycle')).toEqual([]);
    await old.cleanup(false, 2).processBatch();
    expect(old.storage.delete).toHaveBeenCalledTimes(2);
  });

  it('keeps shared profile/onboarding/draft/duplicated cover and media references, including old URL origins', async () => {
    const owner = await user();
    const other = await user();
    const value = key();
    const link = url(value);
    await db.query('INSERT INTO user_photos (user_id, url) VALUES ($1, $2), ($3, $2)', [
      owner.id,
      link,
      other.id
    ]);
    await db.query('INSERT INTO onboarding_states (user_id, main_photo_url) VALUES ($1, $2)', [
      owner.id,
      link
    ]);
    const [category] = await db.query('SELECT id FROM categories LIMIT 1');
    await db.query(
      `INSERT INTO events (organizer_id, category_id, title, description, format, participation_mode, age_restriction, cover_url, media_urls)
      VALUES ($1, $2, 'Draft', 'Draft', 'ONLINE', 'FREE', 'ALL', $3, $4), ($1, $2, 'Copy', 'Copy', 'ONLINE', 'FREE', 'ALL', $3, $4)`,
      [owner.id, category.id, link, JSON.stringify([url(value, 'https://new-origin.example.com')])]
    );
    const { storage, cleanup } = fixture([value]);
    await cleanup().processBatch();
    expect(storage.delete).not.toHaveBeenCalled();
    await db.query('DELETE FROM user_photos WHERE user_id = $1', [owner.id]);
    await db.query('DELETE FROM onboarding_states WHERE user_id = $1', [owner.id]);
    await db.query('DELETE FROM events WHERE organizer_id = $1', [owner.id]);
    await cleanup().processBatch();
    expect(storage.delete).not.toHaveBeenCalled();
    await db.query('DELETE FROM user_photos WHERE user_id = $1', [other.id]);
    await cleanup().processBatch();
    expect(storage.delete).toHaveBeenCalledExactlyOnceWith(value);
  });

  it.each(['before_state', 'after_state'])(
    'conservatively retains historical audit %s image references',
    async (column) => {
      const owner = await user();
      const value = key();
      await db.query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id, ${column}) VALUES ($1, 'ONBOARDING_STEP_PROFILE', 'USER', $1, $2)`,
        [owner.id, JSON.stringify({ mainPhotoUrl: url(value) })]
      );
      const { storage, cleanup } = fixture([value]);
      await cleanup().processBatch();
      expect(storage.delete).not.toHaveBeenCalled();
      await db.query('DELETE FROM audit_logs WHERE actor_id = $1', [owner.id]);
      await cleanup().processBatch();
      expect(storage.delete).toHaveBeenCalledExactlyOnceWith(value);
    }
  );

  it('waits for an in-flight attachment transaction and preserves the newly attached object', async () => {
    const owner = await user();
    const value = key();
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    await runner.query('INSERT INTO user_photos (user_id, url) VALUES ($1, $2)', [
      owner.id,
      url(value)
    ]);
    const { storage, cleanup } = fixture([value]);
    let listed!: () => void;
    const started = new Promise<void>((resolve) => {
      listed = resolve;
    });
    storage.listImagePage.mockImplementationOnce(async () => {
      listed();
      return { objects: [{ key: value, lastModified: new Date(now - grace - 1) }] };
    });
    const running = cleanup().processBatch();
    try {
      await started;
      await runner.commitTransaction();
      await running;
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('fences attachments after tombstoning while S3 deletion is still pending', async () => {
    const owner = await user();
    const value = key();
    const { storage, cleanup } = fixture([value]);
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    storage.delete.mockImplementationOnce(async () => {
      entered();
      await gate;
    });
    const running = cleanup().processBatch();
    await started;
    try {
      await expect(
        db.query('INSERT INTO user_photos (user_id, url) VALUES ($1, $2)', [owner.id, url(value)])
      ).rejects.toMatchObject({ driverError: { constraint: 'image_lifecycle_attachment' } });
    } finally {
      release();
      await running;
    }
    const [state] = await db.query('SELECT state FROM image_lifecycle WHERE key = $1', [value]);
    expect(state.state).toBe('deleted');
    await expect(
      db.query('INSERT INTO onboarding_states (user_id, main_photo_url) VALUES ($1, $2)', [
        owner.id,
        url(value)
      ])
    ).rejects.toMatchObject({ driverError: { code: '23503' } });
  });

  it('continues after partial S3 errors and safely retries tombstones', async () => {
    const first = key();
    const second = key();
    const { storage, cleanup } = fixture([first, second]);
    storage.delete.mockRejectedValueOnce(new Error('S3 unavailable'));
    await cleanup().processBatch();
    expect(storage.delete).toHaveBeenCalledWith(second);
    expect(await db.query("SELECT key FROM image_lifecycle WHERE state = 'deleting'")).toEqual([
      { key: first }
    ]);
    await cleanup().processBatch();
    expect(await db.query("SELECT key FROM image_lifecycle WHERE state = 'deleting'")).toEqual([]);
    await cleanup().processBatch();
    expect(storage.delete).toHaveBeenCalledTimes(3);
  });
});
