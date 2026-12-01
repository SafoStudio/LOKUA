import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAuthEmailOutbox1795784659665 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE auth_email_deliveries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      kind text NOT NULL CHECK (kind IN ('SIGNUP', 'PASSWORD_RESET')),
      proof_id uuid NOT NULL,
      payload text,
      expires_at timestamptz NOT NULL,
      due_at timestamptz DEFAULT now(),
      attempts integer NOT NULL DEFAULT 0,
      failed_at timestamptz,
      completed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query(
      'CREATE INDEX idx_auth_email_due ON auth_email_deliveries (due_at) WHERE due_at IS NOT NULL'
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE auth_email_deliveries');
  }
}
