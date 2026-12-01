import type { DataSource } from 'typeorm';

export class AuthCleanupStore {
  constructor(private readonly dataSource: DataSource) {}

  async deleteExpiredBatch(limit: number): Promise<boolean> {
    let deleted = false;
    for (const table of [
      'refresh_sessions',
      'email_verification_tokens',
      'password_reset_tokens'
    ]) {
      const rows = await this.dataSource.query<{ id: string }[]>(
        `WITH expired AS (
           SELECT id FROM ${table} WHERE expires_at <= now()
           ORDER BY expires_at, id LIMIT $1 FOR UPDATE SKIP LOCKED
         ), deleted AS (
           DELETE FROM ${table} token USING expired
           WHERE token.id = expired.id RETURNING token.id
         ) SELECT id FROM deleted`,
        [limit]
      );
      deleted = rows.length > 0 || deleted;
    }
    return deleted;
  }
}
