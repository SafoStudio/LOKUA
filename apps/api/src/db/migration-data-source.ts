import { env } from '../config/env.js';
import { createDataSource } from './create-data-source.js';

if (env.NODE_ENV === 'production' && !env.DATABASE_URL_DIRECT) {
  throw new Error('DATABASE_URL_DIRECT is required to run production migrations');
}

export const MigrationDataSource = createDataSource(env.DATABASE_URL_DIRECT ?? env.DATABASE_URL);
