import { randomUUID } from 'node:crypto';
import { createNotificationsModule } from '../../src/modules/notifications/index.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDataSource, clearAllTables } from './helpers/test-db.js';
import { NotificationStore } from '../../src/modules/notifications/infrastructure/notification.store.js';
import { NotificationEntity } from '../../src/modules/notifications/infrastructure/persistence/entities/notification.entity.js';
import { UserEntity } from '../../src/modules/users/infrastructure/persistence/entities/user.entity.js';

describe('notification delivery leases with PostgreSQL', () => {
  const db = createTestDataSource();
  const clock = new Date('2030-01-01T00:00:00Z');
  beforeAll(async () => {
    await db.initialize();
  });
  afterAll(async () => {
    await db.destroy();
  });
  beforeEach(async () => {
    await clearAllTables(db);
  });
  function createUser() {
    return db.getRepository(UserEntity).save({
      email: `delivery-${randomUUID()}@example.com`,
      name: 'Delivery',
      emailVerified: true
    });
  }
  async function job() {
    const user = await db
      .getRepository(UserEntity)
      .save({ email: 'delivery@example.com', name: 'Delivery', emailVerified: true });
    return db.getRepository(NotificationEntity).save({
      recipientId: user.id,
      type: 'APPLICATION_APPROVED',
      targetType: 'USER',
      targetId: user.id,
      title: 'Approved',
      message: 'Fixture',
      emailDueAt: new Date(0)
    });
  }
  const row = (id: string) => db.getRepository(NotificationEntity).findOneByOrFail({ id });

  it('persists exponential backoff and terminal failure exactly on attempt eight', async () => {
    const notification = await job();
    const send = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('secret SMTP detail'), { code: 'ETIMEDOUT' }));
    const worker = new NotificationStore(db, send, undefined, () => clock);
    for (let attempt = 1; attempt <= 8; attempt++) {
      expect(await worker.processDelivery()).toBe(true);
      const current = await row(notification.id);
      expect(current.emailAttempts).toBe(attempt);
      expect(current.emailLastErrorCode).toBe('ETIMEDOUT');
      if (attempt < 8) {
        expect(current.emailFailedAt).toBeNull();
        expect(current.emailDueAt).toEqual(
          new Date(clock.getTime() + Math.min(60 * 2 ** (attempt - 1), 3600) * 1000)
        );
        expect(await worker.processDelivery()).toBe(false);
        await db
          .getRepository(NotificationEntity)
          .update(notification.id, { emailDueAt: new Date(0) });
      } else {
        expect(current.emailFailedAt).toEqual(clock);
        expect(current.emailDueAt).toBeNull();
      }
    }
    expect(send).toHaveBeenCalledTimes(8);
    expect(await worker.processDelivery()).toBe(false);
  });

  it('reclaims an expired lease without locks during SMTP and fences late completion', async () => {
    const notification = await job();
    let start!: () => void;
    let finish!: () => void;
    const started = new Promise<void>((resolve) => {
      start = resolve;
    });
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const first = new NotificationStore(db, async () => {
      start();
      await pending;
    });
    const running = first.processDelivery();
    await started;
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query("SET LOCAL lock_timeout = '500ms'");
      await runner.query('SELECT id FROM notifications WHERE id = $1 FOR UPDATE NOWAIT', [
        notification.id
      ]);
      await runner.query(
        "UPDATE notifications SET email_due_at = now() - interval '1 second' WHERE id = $1",
        [notification.id]
      );
      await runner.commitTransaction();
      const second = new NotificationStore(
        db,
        async () => {
          throw new Error('retry');
        },
        undefined,
        () => clock
      );
      await second.processDelivery();
      const claimed = await row(notification.id);
      expect(claimed.emailAttempts).toBe(2);
      finish();
      await running;
      expect(await row(notification.id)).toEqual(claimed);
    } finally {
      finish();
      await running;
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('lets two concurrent workers send distinct deliveries while SMTP is suspended', async () => {
    const first = await job();
    await db.getRepository(NotificationEntity).save({
      recipientId: first.recipientId,
      type: first.type,
      targetType: 'USER',
      targetId: first.targetId,
      title: 'Second',
      message: 'Second',
      emailDueAt: new Date(0)
    });
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const bothStarted = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const titles = new Set<string>();
    const send = vi.fn(async ({ title }: { title: string }) => {
      titles.add(title);
      if (titles.size === 2) entered();
      await gate;
    });
    const running = Promise.all([
      new NotificationStore(db, send).processDelivery(),
      new NotificationStore(db, send).processDelivery()
    ]);
    try {
      await bothStarted;
      expect(send).toHaveBeenCalledTimes(2);
      expect(await db.query('SELECT email_attempts FROM notifications ORDER BY id')).toEqual([
        { email_attempts: 1 },
        { email_attempts: 1 }
      ]);
    } finally {
      release();
      await running;
    }
    expect(await running).toEqual([true, true]);
    expect(await db.query('SELECT id FROM notifications WHERE email_due_at IS NOT NULL')).toEqual(
      []
    );
  });

  it('uses SKIP LOCKED and lets two workers claim distinct deliveries', async () => {
    const first = await job();
    const second = await db.getRepository(NotificationEntity).save({
      recipientId: first.recipientId,
      type: first.type,
      targetType: 'USER',
      targetId: first.targetId,
      title: 'Second',
      message: 'Second',
      emailDueAt: new Date(0)
    });
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    const send = vi.fn().mockResolvedValue(undefined);
    try {
      await runner.query('SELECT id FROM notifications WHERE id = $1 FOR UPDATE', [first.id]);
      await new NotificationStore(db, send).processDelivery();
      expect((await row(second.id)).emailDueAt).toBeNull();
      expect((await row(first.id)).emailAttempts).toBe(0);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
    const results = await Promise.all([
      new NotificationStore(db, send).processDelivery(),
      new NotificationStore(db, send).processDelivery()
    ]);
    expect(results.sort()).toEqual([false, true]);
    expect(send).toHaveBeenCalledTimes(2);
    expect((await row(first.id)).emailDueAt).toBeNull();
  });

  it('retires exhausted jobs in bounded batches without a ninth send and drains the backlog', async () => {
    const first = await job();
    const repository = db.getRepository(NotificationEntity);
    await repository.update(first.id, { emailAttempts: 8 });
    await repository.save(
      Array.from({ length: 6 }, () => ({
        recipientId: first.recipientId,
        type: first.type,
        targetType: first.targetType,
        targetId: first.targetId,
        title: 'Exhausted',
        message: 'Fixture',
        emailDueAt: new Date(0),
        emailAttempts: 8
      }))
    );
    const send = vi.fn().mockResolvedValue(undefined);
    const worker = new NotificationStore(db, send, undefined, () => clock);
    expect(await worker.processDeliveryBatch()).toBe(true);
    expect(await repository.countBy({ emailFailedAt: clock })).toBe(5);
    expect(await worker.processDeliveryBatch()).toBe(true);
    expect(await worker.processDeliveryBatch()).toBe(false);
    expect(send).not.toHaveBeenCalled();
    const records = await repository.find();
    expect(records).toHaveLength(7);
    for (const record of records) {
      expect(record).toMatchObject({
        emailAttempts: 8,
        emailDueAt: null,
        emailFailedAt: clock,
        emailLastErrorCode: 'DELIVERY_LEASE_EXPIRED'
      });
    }
  });

  it('protects a live final lease and fences its late completion after expiry', async () => {
    const notification = await job();
    await db.getRepository(NotificationEntity).update(notification.id, { emailAttempts: 7 });
    let started!: () => void;
    let finish!: () => void;
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const first = new NotificationStore(db, async () => {
      started();
      await pending;
    });
    const running = first.processDelivery();
    const send = vi.fn().mockResolvedValue(undefined);
    const second = new NotificationStore(db, send, undefined, () => clock);
    try {
      await entered;
      expect(await second.processDelivery()).toBe(false);
      expect(await row(notification.id)).toMatchObject({ emailAttempts: 8, emailFailedAt: null });
      await db
        .getRepository(NotificationEntity)
        .update(notification.id, { emailDueAt: new Date(0) });
      expect(await second.processDelivery()).toBe(true);
      const retired = await row(notification.id);
      expect(retired).toMatchObject({ emailAttempts: 8, emailDueAt: null, emailFailedAt: clock });
      finish();
      await running;
      expect(await row(notification.id)).toEqual(retired);
      expect(send).not.toHaveBeenCalled();
    } finally {
      finish();
      await running;
    }
  });

  it('sends eligible jobs alongside exhausted ones, including a successful eighth attempt', async () => {
    const expired = await job();
    const repository = db.getRepository(NotificationEntity);
    await repository.update(expired.id, { emailAttempts: 8 });
    const eligible = await repository.save(
      [0, 7].map((emailAttempts) => ({
        recipientId: expired.recipientId,
        type: expired.type,
        targetType: expired.targetType,
        targetId: expired.targetId,
        title: 'Eligible',
        message: 'Fixture',
        emailDueAt: new Date(0),
        emailAttempts
      }))
    );
    const send = vi.fn().mockResolvedValue(undefined);
    const worker = new NotificationStore(db, send);
    expect(await worker.processDeliveryBatch()).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(await row(expired.id)).toMatchObject({
      emailAttempts: 8,
      emailDueAt: null,
      emailLastErrorCode: 'DELIVERY_LEASE_EXPIRED'
    });
    for (const [index, notice] of eligible.entries()) {
      expect(await row(notice.id)).toMatchObject({
        emailAttempts: index === 0 ? 1 : 8,
        emailDueAt: null,
        emailFailedAt: null
      });
    }
    expect(await worker.processDeliveryBatch()).toBe(false);
  });

  it('handles successful, failed and suppressed deliveries independently in one batch', async () => {
    const first = await job();
    const repository = db.getRepository(NotificationEntity);
    const disabled = await db.getRepository(UserEntity).save({
      email: 'disabled@example.com',
      name: 'Disabled',
      emailVerified: true,
      emailNotificationsEnabled: false
    });
    const [retry, suppressed] = await repository.save([
      {
        recipientId: first.recipientId,
        type: first.type,
        targetType: first.targetType,
        targetId: first.targetId,
        title: 'Retry',
        message: 'Fixture',
        emailDueAt: new Date(0)
      },
      {
        recipientId: disabled.id,
        type: first.type,
        targetType: first.targetType,
        targetId: disabled.id,
        title: 'Suppressed',
        message: 'Fixture',
        emailDueAt: new Date(0)
      }
    ]);
    const send = vi.fn(async ({ title }: { title: string }) => {
      if (title === 'Retry')
        throw Object.assign(new Error('SMTP unavailable'), { code: 'ETIMEDOUT' });
    });
    const worker = new NotificationStore(db, send, undefined, () => clock);
    expect(await worker.processDeliveryBatch()).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(await row(first.id)).toMatchObject({
      emailAttempts: 1,
      emailDueAt: null,
      emailFailedAt: null
    });
    expect(await row(suppressed.id)).toMatchObject({
      emailAttempts: 1,
      emailDueAt: null,
      emailFailedAt: null
    });
    expect(await row(retry.id)).toMatchObject({
      emailAttempts: 1,
      emailDueAt: new Date(clock.getTime() + 60_000),
      emailFailedAt: null,
      emailLastErrorCode: 'ETIMEDOUT'
    });
    expect(await worker.processDeliveryBatch()).toBe(false);
  });
  it('claims notification emails without holding a row lock during SMTP', async () => {
    const [verified, unverified] = await Promise.all([createUser(), createUser()]);
    const users = db.getRepository(UserEntity);
    await users.update(verified.id, {
      status: 'BLOCKED_PERMANENT',
      emailNotificationsEnabled: false
    });
    await users.update(unverified.id, { emailVerified: false });
    const rows = db.getRepository(NotificationEntity);
    const notices = await rows.save(
      [verified, unverified].map((user, index) =>
        rows.create({
          recipientId: user.id,
          type: 'ACCOUNT_STATUS_CHANGED',
          targetType: 'USER',
          targetId: user.id,
          title: 'Account status',
          message: 'Account status changed',
          emailDueAt: new Date(index)
        })
      )
    );
    const delivered: string[] = [];
    let finishSmtp!: () => void;
    const smtpResponse = new Promise<void>((resolve) => {
      finishSmtp = resolve;
    });
    const notifications = createNotificationsModule({
      dataSource: db,
      requireAuth: (_req, _res, next) => next(),
      sendEmail: async ({ to }) => {
        delivered.push(to);
        if (delivered.length === 1) await smtpResponse;
      }
    });
    const firstDelivery = notifications.startDeliveryWorker()();
    try {
      await expect.poll(() => delivered).toEqual([verified.email]);
      const locked = await db.query(
        'SELECT id FROM notifications WHERE id = $1 FOR UPDATE NOWAIT',
        [notices[0].id]
      );
      expect(locked).toEqual([{ id: notices[0].id }]);
      await notifications.startDeliveryWorker()();
    } finally {
      finishSmtp();
      await firstDelivery;
    }

    expect(delivered).toEqual([verified.email]);
    for (const notice of notices) {
      expect(await rows.findOneByOrFail({ id: notice.id })).toMatchObject({
        emailAttempts: 1,
        emailDueAt: null
      });
    }
  });
});
