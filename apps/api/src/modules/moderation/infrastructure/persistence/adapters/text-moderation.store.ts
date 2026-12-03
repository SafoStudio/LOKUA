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
       VALUES ($1, $2::jsonb, now() + interval '24 hours')
       ON CONFLICT (digest) DO UPDATE SET verdict = excluded.verdict, expires_at = excluded.expires_at`,
      [digest, JSON.stringify(verdict)]
    );
  }

  async consumeBudget(actorId: string): Promise<boolean> {
    const key = `content-moderation:${createHash('sha256').update(actorId).digest('hex')}`;
    const [row] = await this.db.query<{ count: number }[]>(
      `INSERT INTO auth_rate_limits (key, count, expires_at)
       VALUES ($1, 1, now() + interval '10 minutes')
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN auth_rate_limits.expires_at <= now() THEN 1 ELSE LEAST(auth_rate_limits.count + 1, 21) END,
         expires_at = CASE WHEN auth_rate_limits.expires_at <= now() THEN excluded.expires_at ELSE auth_rate_limits.expires_at END
       RETURNING count`,
      [key]
    );
    return row.count <= 20;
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
