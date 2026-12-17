import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProtectGeodata1795784659677 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DELETE FROM geocoding_cache');
    await queryRunner.query('ALTER TABLE geocoding_cache DROP COLUMN raw_query');
    await queryRunner.query(`
      UPDATE locations l SET public_coordinates =
        ST_SetSRID(ST_MakePoint(c.longitude, c.latitude), 4326)::geography
      FROM cities c WHERE c.id = l.city_id AND l.is_private
    `);
    await queryRunner.query(`
      UPDATE event_location_snapshot s SET public_coordinates =
        ST_SetSRID(ST_MakePoint(c.longitude, c.latitude), 4326)::geography
      FROM cities c, locations l WHERE c.id = s.city_id AND l.id = s.location_id AND l.is_private
    `);
    // Preserve event foreign keys while removing both copies of the private address.
    await queryRunner.query(`
      CREATE FUNCTION erase_private_locations(owner_id uuid) RETURNS void
      LANGUAGE plpgsql AS $$
      BEGIN
        IF owner_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM users WHERE id = owner_id AND status = 'PENDING_DELETION'
        ) THEN
          RAISE EXCEPTION 'Account is not pending deletion';
        END IF;

        DELETE FROM locations l
        WHERE l.is_private AND l.created_by IS NOT DISTINCT FROM owner_id
          AND NOT EXISTS (SELECT 1 FROM events WHERE primary_location_id = l.id)
          AND NOT EXISTS (SELECT 1 FROM event_occurrences WHERE location_id = l.id)
          AND NOT EXISTS (SELECT 1 FROM event_location_snapshot WHERE location_id = l.id);

        UPDATE event_location_snapshot s
        SET name = c.name, address = '', district_id = NULL,
            coordinates = ST_SetSRID(ST_MakePoint(c.longitude, c.latitude), 4326)::geography,
            public_coordinates = ST_SetSRID(ST_MakePoint(c.longitude, c.latitude), 4326)::geography
        FROM locations l, cities c
        WHERE s.location_id = l.id AND c.id = s.city_id AND l.is_private
          AND l.created_by IS NOT DISTINCT FROM owner_id;

        UPDATE locations l
        SET name = c.name, address = '', district_id = NULL, provider = 'manual',
            provider_place_id = NULL, created_by = NULL, updated_at = now(),
            coordinates = ST_SetSRID(ST_MakePoint(c.longitude, c.latitude), 4326)::geography,
            public_coordinates = ST_SetSRID(ST_MakePoint(c.longitude, c.latitude), 4326)::geography
        FROM cities c WHERE c.id = l.city_id AND l.is_private
          AND l.created_by IS NOT DISTINCT FROM owner_id;
      END;
      $$
    `);
    await queryRunner.query('SELECT erase_private_locations(NULL::uuid)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Erased addresses and original cache entries cannot be recovered.
    await queryRunner.query('DROP FUNCTION erase_private_locations(uuid)');
    await queryRunner.query(
      "ALTER TABLE geocoding_cache ADD COLUMN raw_query text NOT NULL DEFAULT ''"
    );
  }
}
