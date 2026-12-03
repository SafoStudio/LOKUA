import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TypeOrmUnitOfWork, toEntityManager } from '../../src/common/index.js';
import { errorHandler } from '../../src/middlewares/index.js';
import { createNotificationsModule } from '../../src/modules/notifications/index.js';
import type { NotificationInput } from '../../src/modules/notifications/index.js';
import { NotificationStore } from '../../src/modules/notifications/infrastructure/notification.store.js';
import { NotificationEntity } from '../../src/modules/notifications/infrastructure/index.js';
import { UserEntity } from '../../src/modules/users/infrastructure/index.js';
import { createMockAuthUser } from '../fixtures/users.fixture.js';
import { clearAllTables, createTestDataSource } from './helpers/test-db.js';

describe('notification inbox and publication with PostgreSQL', () => {
  const db = createTestDataSource();
  const now = new Date('2030-01-01T00:00:00Z');
  const send = vi.fn().mockResolvedValue(undefined);
  let store: NotificationStore;
  let recipient: UserEntity;
  let api: ReturnType<typeof request>;

  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
    recipient = await db.getRepository(UserEntity).save({
      email: 'inbox@example.com',
      name: 'Recipient',
      emailVerified: true
    });
    store = new NotificationStore(db, send, undefined, () => now);
    const app = express();
    app.use(express.json());
    app.use(
      '/notifications',
      createNotificationsModule({
        dataSource: db,
        sendEmail: send,
        requireAuth: (req, _res, next) => {
          req.user = createMockAuthUser({ id: recipient.id });
          next();
        }
      }).router
    );
    app.use(errorHandler);
    api = request(app);
  });

  it('paginates equal timestamps by ID, scopes cursors to the recipient and marks read idempotently', async () => {
    const stranger = await db
      .getRepository(UserEntity)
      .save({ email: 'other@example.com', name: 'Other' });
    const repository = db.getRepository(NotificationEntity);
    const [older, newer, foreign] = await repository.save(
      [
        ['00000000-0000-4000-8000-000000000001', recipient.id],
        ['00000000-0000-4000-8000-000000000002', recipient.id],
        ['00000000-0000-4000-8000-000000000003', stranger.id]
      ].map(([id, recipientId]) => ({
        id,
        recipientId,
        type: 'ACCOUNT_STATUS_CHANGED' as const,
        targetType: 'USER' as const,
        targetId: recipientId,
        title: 'Status',
        message: 'Status changed',
        createdAt: now
      }))
    );
    const first = await api.get('/notifications').query({ limit: 1 }).expect(200);
    expect(first.body).toMatchObject({
      data: [{ id: newer.id }],
      unreadCount: 2,
      pagination: { nextCursor: newer.id, hasMore: true }
    });
    const second = await api
      .get('/notifications')
      .query({ limit: 1, cursor: newer.id })
      .expect(200);
    expect(second.body).toMatchObject({
      data: [{ id: older.id }],
      unreadCount: 2,
      pagination: { nextCursor: null, hasMore: false }
    });
    for (const cursor of [foreign.id, randomUUID()]) {
      const response = await api.get('/notifications').query({ cursor }).expect(200);
      expect(response.body).toMatchObject({ data: [], unreadCount: 2 });
    }
    await api.patch(`/notifications/${foreign.id}/read`).expect(404);
    await api.patch(`/notifications/${newer.id}/read`).expect(204);
    await api.patch(`/notifications/${newer.id}/read`).expect(204);
    expect(await store.countUnread(recipient.id)).toBe(1);
    expect((await repository.findOneByOrFail({ id: foreign.id })).isRead).toBe(false);
    const [record] = await store.list(recipient.id, 1);
    expect(record).not.toHaveProperty('emailAttempts');
    expect(record).not.toHaveProperty('emailDueAt');
    expect(record).not.toHaveProperty('deduplicationKey');
  });

  it('persists preferences and returns 404 if the account disappears after authentication', async () => {
    expect((await api.get('/notifications/preferences').expect(200)).body.data).toEqual({
      emailEnabled: true
    });
    expect(
      (await api.patch('/notifications/preferences').send({ emailEnabled: false }).expect(200)).body
        .data
    ).toEqual({ emailEnabled: false });
    await expect(store.getPreferences(recipient.id)).resolves.toEqual({ emailEnabled: false });
    await db.getRepository(UserEntity).delete(recipient.id);
    await expect(store.setPreferences(recipient.id, true)).resolves.toBeUndefined();
    await api.patch('/notifications/preferences').send({ emailEnabled: true }).expect(404);
    await api.get('/notifications/preferences').expect(404);
  });

  it('rolls back all publication chunks with the business change and timestamps committed mail with the injected clock', async () => {
    const unitOfWork = new TypeOrmUnitOfWork(db);
    const notifications: NotificationInput[] = Array.from({ length: 501 }, (_, index) => ({
      type: 'APPLICATION_APPROVED',
      targetType: 'USER',
      targetId: recipient.id,
      recipientId: recipient.id,
      deduplicationKey: `test:${recipient.id}:${index}`
    }));
    await expect(
      unitOfWork.run(async (tx) => {
        await toEntityManager(tx)
          .getRepository(UserEntity)
          .update(recipient.id, { name: 'Changed' });
        await store.publish(tx, ...notifications);
        throw new Error('Business change failed');
      })
    ).rejects.toThrow('Business change failed');
    expect(await db.getRepository(NotificationEntity).count()).toBe(0);
    expect((await db.getRepository(UserEntity).findOneByOrFail({ id: recipient.id })).name).toBe(
      'Recipient'
    );
    await unitOfWork.run((tx) => store.publish(tx, ...notifications));
    expect(
      await db
        .getRepository(NotificationEntity)
        .countBy({ recipientId: recipient.id, emailDueAt: now })
    ).toBe(501);
  });

  it('deduplicates concurrent transactional publication and includes event details in the copy', async () => {
    const unitOfWork = new TypeOrmUnitOfWork(db);
    const input: NotificationInput = {
      type: 'PARTICIPANT_REMOVED',
      targetType: 'USER',
      targetId: recipient.id,
      recipientId: recipient.id,
      eventTitle: 'Games',
      reason: 'Changed plans',
      deduplicationKey: `test:${recipient.id}`
    };
    await Promise.all([
      unitOfWork.run((tx) => store.publish(tx, input)),
      unitOfWork.run((tx) => store.publish(tx, input))
    ]);
    const records = await db.getRepository(NotificationEntity).find();
    expect(records).toHaveLength(1);
    expect(records[0].message).toContain('Подія: Games');
    expect(records[0].message).toContain('Причина: Changed plans');
    expect(records[0].emailDueAt).toEqual(now);
  });
});
