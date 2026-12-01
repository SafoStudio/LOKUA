import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RequireEmailFirstSignup1795784659664 implements MigrationInterface {
  name = 'RequireEmailFirstSignup1795784659664';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE passkey_challenges ADD COLUMN signup_verification_id uuid'
    );
    // Pre-deployment signup/enrollment challenges have no email ownership proof.
    await queryRunner.query(
      "DELETE FROM passkey_challenges WHERE type IN ('SIGNUP', 'REGISTRATION')"
    );
    await queryRunner.query(
      'DELETE FROM email_verification_tokens WHERE user_id IN (SELECT id FROM users WHERE NOT email_verified)'
    );
    await queryRunner.query(
      'UPDATE users SET session_version = gen_random_uuid() WHERE NOT email_verified'
    );
    await queryRunner.query(
      'UPDATE refresh_sessions SET revoked_at = now() WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE NOT email_verified)'
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE passkey_challenges DROP COLUMN signup_verification_id');
    // Revoked sessions and invalidated tokens must remain invalid after rollback.
  }
}
