import type { MigrationInterface, QueryRunner } from 'typeorm';

const tables = ['categories', 'interests'] as const;

export class HardenDictionaryIdentity1795784659675 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of tables) {
      const conflicts = await queryRunner.query(
        `
        SELECT 1 FROM ${table}
        GROUP BY lower(btrim(name)) HAVING count(*) > 1
        UNION ALL
        SELECT 1 FROM ${table}
        GROUP BY feed_key HAVING count(*) > 1
        LIMIT 1
      `,
        undefined,
        true
      );
      if (conflicts.records.length) {
        throw new Error(
          `Resolve duplicate normalized names or feed keys in ${table} before migrating. Existing records are preserved.`
        );
      }
      await queryRunner.query(`
        CREATE UNIQUE INDEX uq_${table}_normalized_name ON ${table} (lower(btrim(name)))
      `);
      // A renamed record retains its identity; creating another record must not reuse that key.
      await queryRunner.query(`
        CREATE UNIQUE INDEX uq_${table}_feed_key ON ${table} (feed_key)
      `);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [...tables].reverse()) {
      await queryRunner.query(`DROP INDEX uq_${table}_feed_key`);
      await queryRunner.query(`DROP INDEX uq_${table}_normalized_name`);
    }
  }
}
