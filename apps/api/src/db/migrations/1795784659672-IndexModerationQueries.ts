import type { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexModerationQueries1795784659672 implements MigrationInterface {
  name = 'IndexModerationQueries1795784659672';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX idx_users_block_expiry ON users (blocked_until, id)
       WHERE status = 'BLOCKED_TEMPORARY'`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX idx_users_block_expiry');
  }
}
