import { Client } from 'pg';
import { env, isProduction } from '../config/env.js';

// The HTTP deadline never releases the guard on a still-running DB operation.
export function createReadinessProbe(check: () => Promise<void>, timeoutMs = 1500) {
  let pending: Promise<boolean> | undefined;
  return (): Promise<boolean> => {
    if (pending) return pending;
    let timer: NodeJS.Timeout;
    const operation = Promise.resolve()
      .then(check)
      .then(
        () => true,
        () => false
      );
    const deadline = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    pending = Promise.race([operation, deadline]);
    void operation.finally(() => {
      clearTimeout(timer);
      pending = undefined;
    });
    return pending;
  };
}

export function createDatabaseReadiness() {
  return createReadinessProbe(async () => {
    const client = new Client({
      connectionString: env.DATABASE_URL,
      ssl: isProduction ? { rejectUnauthorized: true } : false,
      connectionTimeoutMillis: 1000,
      query_timeout: 1000,
      statement_timeout: 750,
      application_name: 'lokua-readiness'
    });
    try {
      await client.connect();
      await client.query('SELECT 1');
    } finally {
      await client.end();
    }
  });
}
