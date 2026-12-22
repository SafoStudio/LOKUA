import type { MigrationInterface, QueryRunner } from 'typeorm';
import { isLocalDemoDatabase } from '../is-local-demo-database.js';

export class CorrectLocalDemoAdminEmail1795784659680 implements MigrationInterface {
  private async rename(db: QueryRunner, from: string, to: string) {
    if (!isLocalDemoDatabase(db)) return;
    await db.query('UPDATE users SET email = $3, updated_at = now() WHERE id = $1 AND email = $2', [
      '74b86125-11dc-47a3-8159-b56cf3275583',
      from,
      to
    ]);
  }

  up(db: QueryRunner) {
    return this.rename(db, 'admin@lokia.com', 'admin@lokua.com');
  }

  down(db: QueryRunner) {
    return this.rename(db, 'admin@lokua.com', 'admin@lokia.com');
  }
}
