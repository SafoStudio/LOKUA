import type { DataSource } from 'typeorm';
import { logger } from '../../../common/logger.js';

export interface ImageInventory {
  listImagePage(
    cursor: string | undefined,
    limit: number
  ): Promise<{
    objects: { key: string; lastModified: Date }[];
    nextCursor?: string;
  }>;
  delete(key: string): Promise<void>;
}

// Tombstones and attachment triggers share a per-key transaction advisory lock.
// S3 deletion happens after committing the tombstone, so no DB lock spans the network.
export class ImageCleanupStore {
  private cursor: string | undefined;
  constructor(
    private readonly db: DataSource,
    private readonly storage: ImageInventory,
    private readonly dryRun = true,
    private readonly graceMs = 24 * 60 * 60_000,
    private readonly batchSize = 100,
    private readonly now = Date.now
  ) {}

  async processBatch(): Promise<boolean> {
    const pending = this.dryRun
      ? []
      : await this.db.query<{ key: string }[]>(
          "SELECT key FROM image_lifecycle WHERE state = 'deleting' ORDER BY created_at, key LIMIT $1",
          [this.batchSize]
        );
    let deleted = 0;
    let candidates = 0;
    let failed = 0;
    for (const { key } of pending) {
      try {
        await this.remove(key);
        deleted++;
      } catch {
        failed++;
      }
    }
    const available = this.batchSize - pending.length;
    if (available > 0) {
      const page = await this.storage.listImagePage(this.cursor, available);
      for (const object of page.objects.slice(0, available)) {
        if (
          !/^images\/[0-9a-f-]{36}\/(profile|event)\/[0-9a-f-]{36}\.webp$/.test(object.key) ||
          !Number.isFinite(object.lastModified.getTime()) ||
          object.lastModified.getTime() > this.now() - this.graceMs
        )
          continue;
        const unused = await this.db.transaction(async (tx) => {
          await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
            `image:${object.key}`
          ]);
          const [references] = await tx.query<{ used: boolean }[]>(
            `SELECT
            EXISTS (SELECT 1 FROM user_photos WHERE image_storage_key(url) = $1)
            OR EXISTS (SELECT 1 FROM onboarding_states WHERE image_storage_key(main_photo_url) = $1)
            OR EXISTS (SELECT 1 FROM events WHERE image_storage_key(cover_url) = $1 OR image_storage_keys(media_urls) @> ARRAY[$1]::text[])
            OR EXISTS (SELECT 1 FROM audit_logs WHERE image_storage_key(before_state->>'mainPhotoUrl') = $1 OR image_storage_key(after_state->>'mainPhotoUrl') = $1) AS used`,
            [object.key]
          );
          if (references.used) return false;
          if (!this.dryRun)
            await tx.query(
              'INSERT INTO image_lifecycle (key) VALUES ($1) ON CONFLICT (key) DO NOTHING',
              [object.key]
            );
          return true;
        });
        if (!unused) continue;
        candidates++;
        if (!this.dryRun) {
          try {
            await this.remove(object.key);
            deleted++;
          } catch {
            failed++;
          }
        }
      }
      this.cursor = page.nextCursor;
    }
    logger.info({ dryRun: this.dryRun, candidates, deleted, failed }, 'Image cleanup batch');
    // Poll at a bounded interval even after partial errors; never spin on a failing S3 object.
    return false;
  }

  private async remove(key: string) {
    await this.storage.delete(key);
    await this.db.query(
      "UPDATE image_lifecycle SET state = 'deleted', deleted_at = now() WHERE key = $1",
      [key]
    );
  }
}
