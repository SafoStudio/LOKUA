import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DeferAuthEmailEligibility1795784659668 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE auth_email_deliveries ADD COLUMN prepared_at timestamptz, ADD COLUMN request_key text'
    );
    // Existing deliveries already have a proof and keep their ciphertext/AAD unchanged.
    await runner.query('UPDATE auth_email_deliveries SET prepared_at = created_at');
    await runner.query(
      'CREATE INDEX idx_auth_email_request ON auth_email_deliveries (request_key, kind, created_at, id) WHERE request_key IS NOT NULL'
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    // Old workers cannot prepare intake-only jobs. Erase those requests on rollback.
    await runner.query('DELETE FROM auth_email_deliveries WHERE prepared_at IS NULL');
    await runner.query('DROP INDEX idx_auth_email_request');
    await runner.query(
      'ALTER TABLE auth_email_deliveries DROP COLUMN request_key, DROP COLUMN prepared_at'
    );
  }
}
