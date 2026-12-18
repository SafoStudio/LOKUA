import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';

import type { GenerationGate } from '../types/generation-gate.js';

export class PostgresGenerationGate implements GenerationGate {
  constructor(
    private readonly dataSource: DataSource,
    private readonly consumer: 'assistant' | 'moderation' | 'shared'
  ) {}

  async tryAcquire(): Promise<(() => Promise<void>) | null> {
    const leaseId = randomUUID();
    const [slot] = await this.dataSource.query<{ slot: number }[]>(
      `WITH acquired AS (
       UPDATE assistant_generation_slots
       SET lease_id = $1, expires_at = now() + interval '90 seconds'
       WHERE slot = (
         SELECT slot
         FROM assistant_generation_slots
         WHERE (expires_at IS NULL OR expires_at <= now()) AND ($2 <> 'assistant' OR slot <> 1)
         ORDER BY slot
         FOR UPDATE SKIP LOCKED
         LIMIT 1
       )
       RETURNING slot
       ) SELECT slot FROM acquired`,
      [leaseId, this.consumer]
    );
    if (!slot) return null;

    return async () => {
      await this.dataSource.query(
        'UPDATE assistant_generation_slots SET lease_id = NULL, expires_at = NULL WHERE lease_id = $1',
        [leaseId]
      );
    };
  }
}
