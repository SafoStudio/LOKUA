import type { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexCursorPagination1795784659670 implements MigrationInterface {
  name = 'IndexCursorPagination1795784659670';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX idx_events_feed_cursor ON events (first_starts_at, id)
       WHERE status IN ('PUBLISHED', 'FULL') AND is_hidden_by_admin = false`
    );
    await queryRunner.query(
      'CREATE INDEX idx_events_organizer_cursor ON events (organizer_id, first_starts_at, id)'
    );
    await queryRunner.query(
      `CREATE INDEX idx_events_drafts_cursor ON events (organizer_id, updated_at, id)
       WHERE status = 'DRAFT'`
    );
    await queryRunner.query(
      `CREATE INDEX idx_events_history_cursor ON events (organizer_id, first_ends_at, id)
       WHERE status = 'COMPLETED' AND is_hidden_by_admin = false`
    );
    await queryRunner.query(
      'CREATE INDEX idx_participations_cursor ON event_participations (event_id, status, id)'
    );
    await queryRunner.query(
      `CREATE INDEX idx_discussion_comments_cursor
       ON discussion_comments (event_id, parent_id, created_at, id)`
    );
    await queryRunner.query(
      `CREATE INDEX idx_event_reviews_cursor
       ON event_reviews (event_id, is_pinned, created_at, id)
       WHERE is_hidden_by_admin = false`
    );
    await queryRunner.query('CREATE INDEX idx_reports_cursor ON reports (created_at, id)');
    await queryRunner.query(
      'CREATE INDEX idx_reports_status_cursor ON reports (status, created_at, id)'
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX idx_reports_status_cursor');
    await queryRunner.query('DROP INDEX idx_reports_cursor');
    await queryRunner.query('DROP INDEX idx_event_reviews_cursor');
    await queryRunner.query('DROP INDEX idx_discussion_comments_cursor');
    await queryRunner.query('DROP INDEX idx_participations_cursor');
    await queryRunner.query('DROP INDEX idx_events_history_cursor');
    await queryRunner.query('DROP INDEX idx_events_drafts_cursor');
    await queryRunner.query('DROP INDEX idx_events_organizer_cursor');
    await queryRunner.query('DROP INDEX idx_events_feed_cursor');
  }
}
