import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { env, databaseSsl, isProduction } from '../config/env.js';
import { SafeQueryLogger } from './safe-query-logger.js';

export function createDataSource(url: string) {
  const fromSource = import.meta.url.endsWith('.ts');
  return new DataSource({
    type: 'postgres',
    url,

    ssl: databaseSsl,
    connectTimeoutMS: 10_000,
    extra: isProduction ? { max: 10 } : undefined,

    synchronize: false,

    logging: env.DB_LOGGING ? ['query', 'error', 'warn'] : ['error'],
    logger: new SafeQueryLogger(env.DB_LOGGING),

    entities: [fromSource ? 'src/**/*.entity.ts' : 'dist/**/*.entity.js'],

    migrations: [fromSource ? 'src/db/migrations/*.ts' : 'dist/db/migrations/*.js']
  });
}
