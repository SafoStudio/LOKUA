import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NarrowOrganizerPaginationIndex1795784659673 implements MigrationInterface {
  name = 'NarrowOrganizerPaginationIndex1795784659673';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX idx_events_organizer_cursor');
    await queryRunner.query(
      `CREATE INDEX idx_events_organizer_cursor ON events (organizer_id, first_starts_at, id)
       WHERE status IN ('PUBLISHED', 'FULL')`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX idx_events_organizer_cursor');
    await queryRunner.query(
      'CREATE INDEX idx_events_organizer_cursor ON events (organizer_id, first_starts_at, id)'
    );
  }
}
