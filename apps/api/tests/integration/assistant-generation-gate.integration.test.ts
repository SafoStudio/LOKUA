import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgresAssistantGenerationGate } from '../../src/modules/assistant/infrastructure/persistence/postgres-assistant-generation-gate.js';
import { createTestDataSource } from './helpers/test-db.js';

const db = createTestDataSource();

describe('Shared assistant generation slots', () => {
  beforeAll(async () => {
    await db.initialize();
  });

  afterAll(async () => {
    if (db.isInitialized) {
      await db.query('UPDATE assistant_generation_slots SET lease_id = NULL, expires_at = NULL');
      await db.destroy();
    }
  });

  beforeEach(async () => {
    await db.query('UPDATE assistant_generation_slots SET lease_id = NULL, expires_at = NULL');
  });

  it('admits only two concurrent requests across independent gate instances', async () => {
    const releases = await Promise.all(
      Array.from({ length: 8 }, () => new PostgresAssistantGenerationGate(db).tryAcquire())
    );
    const acquired = releases.filter((release) => release !== null);
    expect(acquired).toHaveLength(2);
    await Promise.all(acquired.map((release) => release()));
    const gate = new PostgresAssistantGenerationGate(db);
    const next = await gate.tryAcquire();
    expect(next).not.toBeNull();
    await next?.();
  });

  it('reclaims expired leases and prevents a late release from clearing a new lease', async () => {
    const gate = new PostgresAssistantGenerationGate(db);
    const oldRelease = await gate.tryAcquire();
    expect(oldRelease).not.toBeNull();
    await db.query(
      "UPDATE assistant_generation_slots SET expires_at = now() - interval '1 second' WHERE lease_id IS NOT NULL"
    );
    const newRelease = await gate.tryAcquire();
    const secondRelease = await gate.tryAcquire();
    expect(newRelease).not.toBeNull();
    expect(secondRelease).not.toBeNull();
    await oldRelease?.();
    expect(await gate.tryAcquire()).toBeNull();
    await newRelease?.();
    await secondRelease?.();
  });
});
