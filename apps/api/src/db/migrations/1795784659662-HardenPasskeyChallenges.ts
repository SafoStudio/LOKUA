import type { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenPasskeyChallenges1795784659662 implements MigrationInterface {
  name = 'HardenPasskeyChallenges1795784659662';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE passkey_challenges ADD COLUMN session_version uuid');
    await queryRunner.query(
      'CREATE INDEX idx_passkey_challenges_expires_at ON passkey_challenges (expires_at)'
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX idx_passkey_challenges_expires_at');
    await queryRunner.query('ALTER TABLE passkey_challenges DROP COLUMN session_version');
  }
}
