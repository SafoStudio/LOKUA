import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddImageLifecycle1795784659666 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE image_lifecycle (
      key text PRIMARY KEY,
      state text NOT NULL DEFAULT 'deleting' CHECK (state IN ('deleting', 'deleted')),
      created_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz
    )`);
    // Compare identity by storage key, including URLs signed with older keys/origins.
    await runner.query(`CREATE FUNCTION image_storage_key(url text) RETURNS text
      LANGUAGE plpgsql IMMUTABLE STRICT AS $$
      DECLARE encoded text; decoded text;
      BEGIN
        encoded := substring(url FROM '/api/v1/media/images/([A-Za-z0-9_-]+)\\.[A-Za-z0-9_-]{43}$');
        IF encoded IS NULL THEN RETURN NULL; END IF;
        decoded := convert_from(decode(translate(encoded, '-_', '+/') || repeat('=', (4 - length(encoded) % 4) % 4), 'base64'), 'UTF8');
        IF decoded ~ '^images/[0-9a-f-]{36}/(profile|event)/[0-9a-f-]{36}\\.webp$' THEN RETURN decoded; END IF;
        RETURN NULL;
      EXCEPTION WHEN OTHERS THEN RETURN NULL;
      END $$`);
    await runner.query(`CREATE FUNCTION image_storage_keys(urls jsonb) RETURNS text[]
      LANGUAGE sql IMMUTABLE STRICT AS $$ SELECT coalesce(array_agg(key ORDER BY key), '{}'::text[])
        FROM (SELECT DISTINCT image_storage_key(value) AS key FROM jsonb_array_elements_text(urls)) entries WHERE key IS NOT NULL $$`);
    await runner.query(`CREATE FUNCTION guard_image_attachment() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE key_value text; data jsonb;
      BEGIN
        data := to_jsonb(NEW);
        FOR key_value IN SELECT DISTINCT key FROM unnest(
          ARRAY[image_storage_key(data->>'url'), image_storage_key(data->>'main_photo_url'), image_storage_key(data->>'cover_url')]
          || image_storage_keys(coalesce(data->'media_urls', '[]'::jsonb))
        ) keys(key) WHERE key IS NOT NULL ORDER BY key
        LOOP
          PERFORM pg_advisory_xact_lock(hashtextextended('image:' || key_value, 0));
          IF EXISTS (SELECT 1 FROM image_lifecycle WHERE key = key_value) THEN
            RAISE EXCEPTION 'Image is no longer available' USING ERRCODE = '23503', CONSTRAINT = 'image_lifecycle_attachment';
          END IF;
        END LOOP;
        RETURN NEW;
      END $$`);
    for (const [table, columns] of [
      ['user_photos', 'url'],
      ['onboarding_states', 'main_photo_url'],
      ['events', 'cover_url, media_urls']
    ]) {
      await runner.query(
        `CREATE TRIGGER guard_image_attachment BEFORE INSERT OR UPDATE OF ${columns} ON ${table} FOR EACH ROW EXECUTE FUNCTION guard_image_attachment()`
      );
    }
    await runner.query('CREATE INDEX idx_photo_image_key ON user_photos (image_storage_key(url))');
    await runner.query(
      'CREATE INDEX idx_onboarding_image_key ON onboarding_states (image_storage_key(main_photo_url))'
    );
    await runner.query(
      'CREATE INDEX idx_event_cover_image_key ON events (image_storage_key(cover_url))'
    );
    await runner.query(
      'CREATE INDEX idx_event_media_image_keys ON events USING gin (image_storage_keys(media_urls))'
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    for (const table of ['user_photos', 'onboarding_states', 'events']) {
      await runner.query(`DROP TRIGGER guard_image_attachment ON ${table}`);
    }
    for (const index of [
      'idx_photo_image_key',
      'idx_onboarding_image_key',
      'idx_event_cover_image_key',
      'idx_event_media_image_keys'
    ]) {
      await runner.query(`DROP INDEX ${index}`);
    }
    await runner.query('DROP FUNCTION guard_image_attachment()');
    await runner.query('DROP FUNCTION image_storage_keys(jsonb)');
    await runner.query('DROP FUNCTION image_storage_key(text)');
    await runner.query('DROP TABLE image_lifecycle');
  }
}
