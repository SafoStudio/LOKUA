import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ModerationHistory1795784659678 implements MigrationInterface {
  async up(db: QueryRunner) {
    // The existing object and reporter indexes do not enforce uniqueness across writers.
    // PostgreSQL rejects legacy duplicates atomically. Never close reports during migration.
    await db.query(`CREATE UNIQUE INDEX uq_reports_active_target
      ON reports (reporter_id, object_type, object_id) WHERE status IN ('NEW', 'IN_PROGRESS')`);
    await db.query(`ALTER TABLE reports
      ADD assigned_at timestamptz,
      ADD resolved_at timestamptz,
      ADD resolved_by uuid REFERENCES users(id) ON DELETE SET NULL,
      ADD target_digest varchar(64)`);
    await db.query(`ALTER TABLE audit_logs
      ALTER COLUMN actor_id DROP NOT NULL,
      ADD actor_type varchar(10) NOT NULL DEFAULT 'USER',
      ADD CONSTRAINT chk_audit_actor CHECK (
        (actor_type = 'SYSTEM' AND actor_id IS NULL AND action = 'USER_BLOCK_EXPIRED') OR
        (actor_type = 'USER' AND actor_id IS NOT NULL)
      )`);
  }

  async down(db: QueryRunner) {
    // Refuse to discard system audit entries or attribute them to a human.
    await db.query(`ALTER TABLE audit_logs DROP CONSTRAINT chk_audit_actor,
      ALTER COLUMN actor_id SET NOT NULL, DROP COLUMN actor_type`);
    await db.query(
      'ALTER TABLE reports DROP COLUMN assigned_at, DROP COLUMN resolved_at, DROP COLUMN resolved_by, DROP COLUMN target_digest'
    );
    await db.query('DROP INDEX uq_reports_active_target');
  }
}
