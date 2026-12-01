import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { env, isDev, isProduction } from '../config/env.js';
import { SafeQueryLogger } from './safe-query-logger.js';

export function createDataSource(url: string) {
  return new DataSource({
    type: 'postgres',
    url,

    ssl: isProduction ? { rejectUnauthorized: true } : false,
    connectTimeoutMS: 10_000,
    extra: isProduction ? { max: 10 } : undefined,

    synchronize: false,

    logging: env.DB_LOGGING ? ['query', 'error', 'warn'] : ['error'],
    logger: new SafeQueryLogger(env.DB_LOGGING),

    entities: [isDev ? 'src/**/*.entity.ts' : 'dist/**/*.entity.js'],

    migrations: [isDev ? 'src/db/migrations/*.ts' : 'dist/db/migrations/*.js']
  });
}
