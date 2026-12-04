import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ReleaseHiddenReviewPins1795784659676 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE event_reviews review
      SET is_pinned = false, updated_at = now()
      FROM events event
      WHERE review.event_id = event.id AND review.is_pinned
        AND (review.is_hidden_by_admin OR event.is_hidden_by_admin)
    `);
  }

  async down(): Promise<void> {
    // Restoring pins could exceed the organizer quota after new reviews have been pinned.
  }
}
