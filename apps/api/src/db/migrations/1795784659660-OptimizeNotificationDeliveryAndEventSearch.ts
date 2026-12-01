import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OptimizeNotificationDeliveryAndEventSearch1795784659660 implements MigrationInterface {
  name = 'OptimizeNotificationDeliveryAndEventSearch1795784659660';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "pg_trgm"');

    await queryRunner.query(
      'ALTER TABLE "notifications" ADD "email_failed_at" TIMESTAMP WITH TIME ZONE'
    );
    await queryRunner.query(
      'ALTER TABLE "notifications" ADD "email_last_error_code" character varying(80)'
    );

    await queryRunner.query('DROP INDEX "public"."idx_notifications_email_due"');
    await queryRunner.query('DROP INDEX "public"."idx_notifications_recipient_id"');
    await queryRunner.query(
      'CREATE INDEX "idx_notifications_email_due" ON "notifications" ("email_due_at", "id") WHERE "email_due_at" IS NOT NULL AND "email_failed_at" IS NULL'
    );
    await queryRunner.query(
      'CREATE INDEX "idx_notifications_recipient_feed" ON "notifications" ("recipient_id", "created_at", "id")'
    );

    await queryRunner.query(
      'CREATE INDEX "idx_events_title_trgm" ON "events" USING GIN ("title" gin_trgm_ops)'
    );
    await queryRunner.query(
      'CREATE INDEX "idx_events_description_trgm" ON "events" USING GIN ("description" gin_trgm_ops)'
    );
    await queryRunner.query(
      'CREATE INDEX "idx_tags_name_trgm" ON "tags" USING GIN ("name" gin_trgm_ops)'
    );
    await queryRunner.query(
      'CREATE INDEX "idx_event_tags_tag_event" ON "event_tags" ("tag_id", "event_id")'
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "public"."idx_event_tags_tag_event"');
    await queryRunner.query('DROP INDEX "public"."idx_tags_name_trgm"');
    await queryRunner.query('DROP INDEX "public"."idx_events_description_trgm"');
    await queryRunner.query('DROP INDEX "public"."idx_events_title_trgm"');
    await queryRunner.query('DROP INDEX "public"."idx_notifications_recipient_feed"');
    await queryRunner.query('DROP INDEX "public"."idx_notifications_email_due"');
    await queryRunner.query(
      'CREATE INDEX "idx_notifications_email_due" ON "notifications" ("email_due_at")'
    );
    await queryRunner.query(
      'CREATE INDEX "idx_notifications_recipient_id" ON "notifications" ("recipient_id")'
    );
    await queryRunner.query('ALTER TABLE "notifications" DROP COLUMN "email_last_error_code"');
    await queryRunner.query('ALTER TABLE "notifications" DROP COLUMN "email_failed_at"');
  }
}
