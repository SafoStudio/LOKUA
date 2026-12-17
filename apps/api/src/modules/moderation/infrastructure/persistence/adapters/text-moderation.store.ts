import { policy } from '../../../text-policy.js';
import { createHash } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { z } from 'zod';
import { textModerationRules } from '../../../application/ports/text-moderation.js';
import type {
  TextModerationStore,
  TextVerdict
} from '../../../application/ports/text-moderation.js';

const verdictSchema = z
  .array(z.strictObject({ field: z.string().max(100), rule: z.enum(textModerationRules) }))
  .max(20);

export class PostgresTextModerationStore implements TextModerationStore {
  constructor(private readonly db: DataSource) {}

  async find(digest: string): Promise<TextVerdict | null> {
    const [row] = await this.db.query<{ verdict: unknown }[]>(
      'SELECT verdict FROM content_moderation_cache WHERE digest = $1 AND expires_at > now()',
      [digest]
    );
    return row ? verdictSchema.parse(row.verdict) : null;
  }

  async save(digest: string, verdict: TextVerdict): Promise<void> {
    await this.db.query(
      `INSERT INTO content_moderation_cache (digest, verdict, expires_at)
       VALUES ($1, $2::jsonb, now() + $3 * interval '1 hour')
       ON CONFLICT (digest) DO UPDATE SET verdict = excluded.verdict, expires_at = excluded.expires_at`,
      [digest, JSON.stringify(verdict), policy.cacheHours]
    );
  }

  async reserveBudget(actorId: string) {
    const key = `content-moderation:${createHash('sha256').update(actorId).digest('hex')}`;
    const [row] = await this.db.query<{ window: string }[]>(
      `INSERT INTO auth_rate_limits (key, count, expires_at)
       VALUES ($1, 1, now() + $2 * interval '1 minute')
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN auth_rate_limits.expires_at <= now() THEN 1 ELSE auth_rate_limits.count + 1 END,
         expires_at = CASE WHEN auth_rate_limits.expires_at <= now() THEN excluded.expires_at ELSE auth_rate_limits.expires_at END
       WHERE auth_rate_limits.expires_at <= now() OR auth_rate_limits.count < $3
       RETURNING expires_at::text AS "window"`,
      [key, policy.windowMinutes, policy.budget]
    );
    if (!row) return null;
    // A late failure must never credit a different window.
    return async () => {
      await this.db.query(
        'UPDATE auth_rate_limits SET count = count - 1 WHERE key = $1 AND expires_at = $2::timestamptz AND count > 0',
        [key, row.window]
      );
    };
  }

  async deleteExpiredBatch(): Promise<boolean> {
    const rows = await this.db.query<{ digest: string }[]>(
      `WITH expired AS (
         SELECT digest FROM content_moderation_cache WHERE expires_at <= now()
         ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
       ), removed AS (
         DELETE FROM content_moderation_cache cache USING expired WHERE cache.digest = expired.digest RETURNING cache.digest
       ) SELECT digest FROM removed`
    );
    return rows.length > 0;
  }
}
