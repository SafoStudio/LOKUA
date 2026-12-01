import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { DataSource } from 'typeorm';
import { createTestDataSource, isDatabaseReachable, clearAllTables } from './helpers/test-db.js';
import {
  PasskeyCredentialEntity,
  PasskeyCredentialRepositoryAdapter
} from '../../src/modules/auth/infrastructure/index.js';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const SESSION_VERSION = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const dataSource: DataSource = createTestDataSource();
const dbAvailable = await isDatabaseReachable(createTestDataSource());

describe.skipIf(!dbAvailable)('Passkey registration session checks', () => {
  let repository: PasskeyCredentialRepositoryAdapter;

  beforeAll(async () => {
    await dataSource.initialize();
    repository = new PasskeyCredentialRepositoryAdapter(
      dataSource.getRepository(PasskeyCredentialEntity)
    );
  });

  afterAll(async () => {
    if (dataSource.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await clearAllTables(dataSource);
    await dataSource.query(
      'INSERT INTO users (id, email, name, email_verified, session_version) VALUES ($1, $2, $3, true, $4)',
      [USER_ID, 'user@example.com', 'User', SESSION_VERSION]
    );
  });

  it('rejects credential creation from a superseded session', async () => {
    await expect(
      repository.createForSession(
        {
          userId: USER_ID,
          credentialId: 'new-credential',
          publicKey: Buffer.from('public-key'),
          counter: '0',
          transports: ['internal'],
          backedUp: false
        },
        null
      )
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(await dataSource.getRepository(PasskeyCredentialEntity).count()).toBe(0);
  });

  it('rejects an unverified account under the same lock used to create credentials', async () => {
    await dataSource.query('UPDATE users SET email_verified = false WHERE id = $1', [USER_ID]);
    await expect(
      repository.createForSession(
        {
          userId: USER_ID,
          credentialId: 'new-credential',
          publicKey: Buffer.from('key'),
          counter: '0',
          transports: null,
          backedUp: false
        },
        SESSION_VERSION
      )
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(await dataSource.getRepository(PasskeyCredentialEntity).count()).toBe(0);
  });
});
