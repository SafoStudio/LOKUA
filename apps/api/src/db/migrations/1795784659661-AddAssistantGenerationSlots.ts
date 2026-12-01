import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAssistantGenerationSlots1795784659661 implements MigrationInterface {
  name = 'AddAssistantGenerationSlots1795784659661';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "assistant_generation_slots" (
        "slot" smallint PRIMARY KEY,
        "lease_id" uuid,
        "expires_at" TIMESTAMP WITH TIME ZONE
      )`
    );
    await queryRunner.query('INSERT INTO "assistant_generation_slots" ("slot") VALUES (1), (2)');
    await queryRunner.query(
      'CREATE UNIQUE INDEX "idx_assistant_generation_slots_lease_id" ON "assistant_generation_slots" ("lease_id") WHERE "lease_id" IS NOT NULL'
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "assistant_generation_slots"');
  }
}
