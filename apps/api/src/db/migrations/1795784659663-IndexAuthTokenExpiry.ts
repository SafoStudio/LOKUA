import type { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexAuthTokenExpiry1795784659663 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'refresh_sessions',
      'email_verification_tokens',
      'password_reset_tokens'
    ]) {
      await queryRunner.query(`CREATE INDEX idx_${table}_expiry ON ${table} (expires_at, id)`);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'refresh_sessions',
      'email_verification_tokens',
      'password_reset_tokens'
    ]) {
      await queryRunner.query(`DROP INDEX idx_${table}_expiry`);
    }
  }
}
