import type { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexLocationMapBounds1795784659671 implements MigrationInterface {
  name = 'IndexLocationMapBounds1795784659671';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX idx_locations_public_coordinates_bbox
       ON locations USING gist ((public_coordinates::geometry))`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX idx_locations_public_coordinates_bbox');
  }
}
