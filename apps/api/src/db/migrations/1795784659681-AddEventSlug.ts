import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEventSlug1795784659681 implements MigrationInterface {
  name = 'AddEventSlug1795784659681';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE events ADD COLUMN slug varchar(160)`);
    await queryRunner.query(`
      CREATE FUNCTION event_slug_base(title text) RETURNS text
      LANGUAGE plpgsql IMMUTABLE STRICT AS $$
      DECLARE
        result text := lower(title);
        letters text := 'абвгґдеєёжзиіїйклмнопрстуфхцчшщъыьэюя';
        replacements text[] := ARRAY[
          'a','b','v','h','g','d','e','ye','yo','zh','z','i','i','yi','y','k','l','m','n',
          'o','p','r','s','t','u','f','kh','ts','ch','sh','shch','','y','','e','yu','ya'
        ];
      BEGIN
        FOR i IN 1..char_length(letters) LOOP
          result := replace(result, substr(letters, i, 1), replacements[i]);
        END LOOP;
        result := regexp_replace(normalize(result, NFKD), '[̀-ͯ]', '', 'g');
        result := regexp_replace(result, '[^a-z0-9]+', '-', 'g');
        result := trim(both '-' FROM left(result, 120));
        IF result = '' THEN
          result := 'event';
        END IF;
        IF result IN ('new', 'me', 'map')
          OR result ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
          result := result || '-event';
        END IF;
        RETURN result;
      END;
      $$`);
    await queryRunner.query(`
      CREATE FUNCTION next_event_slug(title text) RETURNS text
      LANGUAGE plpgsql VOLATILE STRICT AS $$
      DECLARE
        base text := event_slug_base(title);
        candidate text := base;
        suffix integer := 1;
      BEGIN
        -- Serialize allocation across titles, including overlapping numeric suffixes.
        PERFORM pg_advisory_xact_lock(hashtext('events'), hashtext('slug'));
        WHILE EXISTS (SELECT 1 FROM events WHERE slug = candidate) LOOP
          suffix := suffix + 1;
          candidate := base || '-' || suffix;
        END LOOP;
        RETURN candidate;
      END;
      $$`);
    await queryRunner.query('CREATE UNIQUE INDEX uq_events_slug ON events (slug)');
    await queryRunner.query(`
      DO $$
      DECLARE existing record;
      BEGIN
        FOR existing IN SELECT id, title FROM events ORDER BY created_at, id LOOP
          UPDATE events SET slug = next_event_slug(existing.title) WHERE id = existing.id;
        END LOOP;
      END;
      $$`);
    await queryRunner.query(`
      CREATE FUNCTION assign_event_slug() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        NEW.slug := next_event_slug(NEW.title);
        RETURN NEW;
      END;
      $$`);
    await queryRunner.query(`
      CREATE TRIGGER assign_event_slug_before_insert
      BEFORE INSERT ON events FOR EACH ROW EXECUTE FUNCTION assign_event_slug()
    `);
    await queryRunner.query(`
      ALTER TABLE events ALTER COLUMN slug SET NOT NULL,
        ALTER COLUMN slug SET DEFAULT '',
        ADD CONSTRAINT chk_events_slug CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TRIGGER assign_event_slug_before_insert ON events');
    await queryRunner.query('DROP FUNCTION assign_event_slug()');
    await queryRunner.query('DROP FUNCTION next_event_slug(text)');
    await queryRunner.query('DROP FUNCTION event_slug_base(text)');
    await queryRunner.query('ALTER TABLE events DROP COLUMN slug');
  }
}
