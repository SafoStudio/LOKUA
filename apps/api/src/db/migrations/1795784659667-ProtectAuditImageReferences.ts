import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProtectAuditImageReferences1795784659667 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Historical onboarding snapshots retain their objects conservatively.
    await runner.query(`CREATE FUNCTION guard_audit_image_reference() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE key_value text;
      BEGIN
        FOR key_value IN SELECT DISTINCT key FROM unnest(ARRAY[
          image_storage_key(NEW.before_state->>'mainPhotoUrl'),
          image_storage_key(NEW.after_state->>'mainPhotoUrl')
        ]) keys(key) WHERE key IS NOT NULL ORDER BY key
        LOOP
          PERFORM pg_advisory_xact_lock(hashtextextended('image:' || key_value, 0));
          IF EXISTS (SELECT 1 FROM image_lifecycle WHERE key = key_value) THEN
            RAISE EXCEPTION 'Image is no longer available' USING ERRCODE = '23503', CONSTRAINT = 'image_lifecycle_attachment';
          END IF;
        END LOOP;
        RETURN NEW;
      END $$`);
    await runner.query(`CREATE TRIGGER guard_audit_image_reference BEFORE INSERT OR UPDATE OF before_state, after_state
      ON audit_logs FOR EACH ROW EXECUTE FUNCTION guard_audit_image_reference()`);
    await runner.query(
      "CREATE INDEX idx_audit_before_image_key ON audit_logs (image_storage_key(before_state->>'mainPhotoUrl'))"
    );
    await runner.query(
      "CREATE INDEX idx_audit_after_image_key ON audit_logs (image_storage_key(after_state->>'mainPhotoUrl'))"
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TRIGGER guard_audit_image_reference ON audit_logs');
    await runner.query('DROP FUNCTION guard_audit_image_reference()');
    await runner.query('DROP INDEX idx_audit_before_image_key');
    await runner.query('DROP INDEX idx_audit_after_image_key');
  }
}
