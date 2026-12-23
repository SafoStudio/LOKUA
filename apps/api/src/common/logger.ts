import 'dotenv/config';
import pino from 'pino';
import type { LoggerOptions } from 'pino';
import { safeError } from './safe-error.js';

const isTest = process.env.NODE_ENV === 'test';
const isDevelopment = process.env.NODE_ENV === 'development';

export const loggerOptions: LoggerOptions = {
  serializers: { err: safeError, error: safeError },
  redact: {
    paths: [
      'password',
      'passwordHash',
      'token',
      'email',
      'authorization',
      'cookie',
      'parameters',
      'req.headers',
      'res.headers'
    ],
    censor: '[REDACTED]'
  },
  level: isTest ? 'silent' : (process.env.LOG_LEVEL ?? 'info'),

  transport:
    isDevelopment && process.env.LOG_PRETTY !== 'false'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname'
          }
        }
      : undefined
};

export const logger = pino(loggerOptions);
