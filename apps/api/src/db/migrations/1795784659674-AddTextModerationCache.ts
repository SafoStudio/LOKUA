import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTextModerationCache1795784659674 implements MigrationInterface {
  name = 'AddTextModerationCache1795784659674';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE content_moderation_cache (
      digest char(64) PRIMARY KEY, verdict jsonb NOT NULL, expires_at timestamptz NOT NULL
    )`);
    await queryRunner.query(
      'CREATE INDEX idx_content_moderation_cache_expiry ON content_moderation_cache (expires_at)'
    );
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE content_moderation_cache');
  }
}
