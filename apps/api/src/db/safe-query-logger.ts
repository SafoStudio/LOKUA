import { createHmac, randomBytes } from 'node:crypto';
import type { Logger } from 'typeorm';
import { logger } from '../common/logger.js';

// Process-local key prevents dictionary recovery of SQL literals from operation IDs.
const operationHashKey = randomBytes(32);

export class SafeQueryLogger implements Logger {
  constructor(
    private readonly verbose: boolean,
    private readonly output = logger
  ) {}

  logQuery(query: string) {
    if (this.verbose) this.output.debug({ operationId: this.operationId(query) }, 'Database query');
  }

  logQueryError(error: string | Error, query: string) {
    this.output.error(
      { err: error, operationId: this.operationId(query) },
      'Database query failed'
    );
  }

  logQuerySlow(time: number, query: string) {
    this.output.warn(
      { durationMs: time, operationId: this.operationId(query) },
      'Slow database query'
    );
  }

  logSchemaBuild() {}
  logMigration() {}
  log() {}

  private operationId(query: string) {
    return createHmac('sha256', operationHashKey).update(query).digest('hex').slice(0, 16);
  }
}
