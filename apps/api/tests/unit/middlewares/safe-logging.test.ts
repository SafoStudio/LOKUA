import pino from 'pino';
import { QueryFailedError } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { loggerOptions } from '../../../src/common/logger.js';
import { SafeQueryLogger } from '../../../src/db/safe-query-logger.js';

describe('safe structured diagnostics', () => {
  it('does not emit SQL, parameters, error messages/details/causes or credentials at trace level', () => {
    let output = '';
    const log = pino(
      { ...loggerOptions, transport: undefined, level: 'trace' },
      {
        write: (chunk) => {
          output += chunk;
        }
      }
    );
    const secrets = [
      'private@example.com',
      'password-fixture',
      'hash-fixture',
      'token-fixture',
      'cookie-fixture'
    ];
    const driver = Object.assign(new Error(secrets.join(' ')), {
      code: '23505',
      constraint: 'UQ_aabbccddeeff0011',
      detail: secrets,
      cause: { token: secrets[3] }
    });
    const sql = `INSERT INTO credentials VALUES ('${secrets.join("','")}')`;
    const error = new QueryFailedError(sql, secrets, driver);
    log.error({ err: error }, 'Request error');
    const queries = new SafeQueryLogger(true, log);
    queries.logQuery(sql);
    queries.logQueryError(error, sql);
    queries.logQuerySlow(100, sql);
    log.info(
      {
        email: secrets[0],
        password: secrets[1],
        passwordHash: secrets[2],
        token: secrets[3],
        cookie: secrets[4]
      },
      'Fixture'
    );
    for (const secret of secrets) expect(output).not.toContain(secret);
    expect(output).not.toContain('INSERT INTO');
    expect(output).toContain('23505');
    expect(output).toContain('QueryFailedError');
    expect(output).toContain('UQ_aabbccddeeff0011');
    expect(output).toContain('operationId');
  });
});
