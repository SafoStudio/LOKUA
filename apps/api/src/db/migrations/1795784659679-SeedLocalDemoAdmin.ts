import bcrypt from 'bcryptjs';
import type { MigrationInterface, QueryRunner } from 'typeorm';
import { isLocalDemoDatabase } from '../is-local-demo-database.js';

const id = '74b86125-11dc-47a3-8159-b56cf3275583';
const email = 'admin@lokia.com';

export class SeedLocalDemoAdmin1795784659679 implements MigrationInterface {
  async up(db: QueryRunner) {
    if (!isLocalDemoDatabase(db)) return;
    await db.query(
      `WITH account AS (
        INSERT INTO users (id, email, name, role, status, email_verified, onboarding_completed,
          birth_date, city_id, terms_accepted_at, email_notifications_enabled)
        VALUES ($1, $2, 'Адміністратор LOKUA', 'ADMIN', 'ACTIVE', true, true,
          DATE '1990-04-15', (SELECT id FROM cities WHERE slug = 'kyiv' AND country_code = 'UA'), now(), false)
        RETURNING id
      )
      INSERT INTO password_credentials (user_id, password_hash) SELECT id, $3 FROM account`,
      [id, email, await bcrypt.hash('12345678', 12)]
    );
  }

  async down(db: QueryRunner) {
    if (isLocalDemoDatabase(db))
      await db.query('DELETE FROM users WHERE id = $1 AND email = $2', [id, email]);
  }
}
