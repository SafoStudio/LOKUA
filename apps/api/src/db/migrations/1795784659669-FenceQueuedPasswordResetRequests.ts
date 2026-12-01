import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FenceQueuedPasswordResetRequests1795784659669 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Intake does not read accounts. Check this boundary under the worker's account lock.
    await runner.query('ALTER TABLE users ADD COLUMN auth_changed_at timestamptz');
    await runner.query(`CREATE FUNCTION track_account_auth_change() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.session_version IS DISTINCT FROM OLD.session_version
          OR NEW.email IS DISTINCT FROM OLD.email OR NEW.status IS DISTINCT FROM OLD.status THEN
          NEW.auth_changed_at := clock_timestamp();
        END IF;
        RETURN NEW;
      END $$`);
    await runner.query(`CREATE TRIGGER track_account_auth_change BEFORE UPDATE OF session_version, email, status ON users
      FOR EACH ROW EXECUTE FUNCTION track_account_auth_change()`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TRIGGER track_account_auth_change ON users');
    await runner.query('DROP FUNCTION track_account_auth_change()');
    await runner.query('ALTER TABLE users DROP COLUMN auth_changed_at');
  }
}
