import 'dotenv/config';
import { z } from 'zod';
import { logger } from '../common/index.js';
import { envSchema } from './env.schema.js';

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  logger.fatal({ errors: z.treeifyError(parsedEnv.error) }, 'Invalid environment variables');
  process.exit(1);
}

export const env = parsedEnv.data;

export const isDev = env.NODE_ENV === 'development';
export const isProduction = env.NODE_ENV === 'production';
export const isSecureCookies = isProduction;
export const databaseSsl =
  (env.DATABASE_SSL_MODE ?? (isProduction ? 'require' : 'disable')) === 'require'
    ? { rejectUnauthorized: true }
    : false;
