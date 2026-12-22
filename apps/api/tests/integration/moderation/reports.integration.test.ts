import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import express, { type RequestHandler } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createTestDataSource } from '../helpers/test-db.js';
import { TypeOrmUnitOfWork } from '../../../src/common/index.js';
import { errorHandler } from '../../../src/middlewares/index.js';
import { createDictionariesModule } from '../../../src/modules/dictionaries/index.js';
import { createGeolocationModule } from '../../../src/modules/geolocation/index.js';
import { createUsersModule, type AuthUser } from '../../../src/modules/users/index.js';
import {
  UserEntity,
  UserRepositoryAdapter
} from '../../../src/modules/users/infrastructure/index.js';
import { createNotificationsModule } from '../../../src/modules/notifications/index.js';
import { NotificationEntity } from '../../../src/modules/notifications/infrastructure/index.js';
import { createModerationModule } from '../../../src/modules/moderation/index.js';
import { AuditLogEntity } from '../../../src/modules/moderation/infrastructure/index.js';
import { createEventsModule } from '../../../src/modules/events/index.js';
import type { LocationProvider } from '../../../src/modules/geolocation/index.js';
import { EventManagementService } from '../../../src/modules/events/application/services/event-management.service.js';
import { EventManagementRepositoryAdapter } from '../../../src/modules/events/infrastructure/persistence/adapters/event-management.repository.adapter.js';
import type { CreateEventData } from '../../../src/modules/events/application/index.js';
import {
  DiscussionCommentEntity,
  EventEntity
} from '../../../src/modules/events/infrastructure/index.js';

describe('Moderation with PostgreSQL', () => {
  const dataSource = createTestDataSource();
  const userIds: string[] = [];
  let locations: LocationProvider;
  let categoryId: string;
  let manageEvent: EventManagementService;
  const now = new Date('2026-11-25T12:00:00Z');
  beforeAll(async () => {
    await dataSource.initialize();
    const { categories, cities, countries } = createDictionariesModule({ dataSource });
    categoryId = (await categories.listActive())[0].id;
    const users = createUsersModule({ dataSource });
    const textModeration = { async assertAllowed() {} };
    locations = createGeolocationModule({
      dataSource,
      cities,
      countries,
      users: users.authUsers,
      requireAuth: (_req, _res, next) => next(),
      textModeration
    }).locations;
    manageEvent = new EventManagementService(
      new EventManagementRepositoryAdapter(dataSource.getRepository(EventEntity)),
      new TypeOrmUnitOfWork(dataSource),
      users.access,
      users.authUsers,
      categories,
      locations,
      () => now,
      undefined,
      undefined,
      textModeration
    );
  });
  afterAll(async () => {
    if (!dataSource.isInitialized) return;
    try {
      await dataSource.query('DELETE FROM events WHERE organizer_id = ANY($1::uuid[])', [userIds]);
      await dataSource.query(
        "DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[]) OR (target_type = 'USER' AND target_id = ANY($1::uuid[]))",
        [userIds]
      );
      await dataSource.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
    } finally {
      await dataSource.destroy();
    }
  });

  async function publishForFeed(owner: AuthUser, patch: Partial<CreateEventData>) {
    const draft = await manageEvent.create(owner, eventData(patch));
    return manageEvent.publish(owner, draft.id);
  }
  function createModerationApi(testUsers: AuthUser[]) {
    return createModerationContext(testUsers).api;
  }
  async function createUser(): Promise<AuthUser> {
    const repo = new UserRepositoryAdapter(dataSource.getRepository(UserEntity));
    const user = await repo.create({ email: `${randomUUID()}@example.com`, name: 'Event test' });
    userIds.push(user.id);
    await dataSource.getRepository(UserEntity).update(user.id, {
      birthDate: new Date('2000-01-01T00:00:00Z'),
      emailVerified: true,
      onboardingCompleted: true
    });
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: 'USER',
      status: 'ACTIVE',
      emailVerified: true,
      onboardingCompleted: true,
      birthDate: new Date('2000-01-01T00:00:00Z')
    };
  }

  function eventData(patch: Partial<CreateEventData> = {}): CreateEventData {
    return {
      categoryId,
      title: 'API event',
      description: 'Event lifecycle test',
      format: 'ONLINE',
      onlineUrl: 'https://example.com/meeting',
      participationMode: 'FREE',
      ageRestriction: 'ALL',
      isFree: true,
      firstStartsAt: new Date('2026-11-26T12:00:00Z'),
      firstEndsAt: new Date('2026-11-26T14:00:00Z'),
      ...patch
    };
  }

  async function createListeningModerationApi(testUsers: AuthUser[]) {
    // Start before concurrent requests so Supertest needs no per-request startup listeners.
    const server = createServer(createModerationContext(testUsers).app);
    onTestFinished(async () => {
      if (!server.listening) return;
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    });
    await once(server.listen(0, '127.0.0.1'), 'listening');
    return request(server);
  }

  function createModerationContext(testUsers: AuthUser[]) {
    const viewers = new Map<string, AuthUser>(testUsers.map((user) => [user.id, user]));
    const optionalAuth: RequestHandler = (req, _res, next) => {
      const user = viewers.get(req.get('X-Test-User') ?? '');
      if (user) req.user = user;
      next();
    };
    const requireAuth: RequestHandler = (req, res, next) => {
      optionalAuth(req, res, () => {
        if (req.user) next();
        else res.sendStatus(401);
      });
    };
    const users = createUsersModule({ dataSource });
    const notifications = createNotificationsModule({
      dataSource,
      requireAuth,
      sendEmail: async () => {}
    });
    const moderation = createModerationModule({
      textModerationMode: 'off',
      dataSource,
      users: users.users,
      authUsers: users.authUsers,
      access: users.access,
      blocks: users.blocks,
      notifications: notifications.publisher,
      requireAuth,
      requireRole:
        (...roles) =>
        (req, res, next) => {
          if (req.user && roles.includes(req.user.role)) next();
          else res.sendStatus(403);
        }
    });
    const app = express();
    app.use(express.json());
    const { categories, cities } = createDictionariesModule({ dataSource });
    const events = createEventsModule({
      dataSource,
      categories,
      cities,
      locations,
      authUsers: users.authUsers,
      access: users.access,
      profiles: users.profiles,
      blocks: users.blocks,
      requireAuth,
      optionalAuth,
      textModeration: moderation.textModeration
    });
    app.use('/events', events.router);
    app.use('/admin', moderation.adminUsersRouter);
    app.use('/reports', moderation.reportsRouter);
    app.use(errorHandler);
    return { api: request(app), app, moderation };
  }
  it('checks the parent author and visibility before accepting a reply report', async () => {
    const [owner, reporter, author] = await Promise.all([createUser(), createUser(), createUser()]);
    const api = createModerationApi([reporter]);
    const event = await publishForFeed(owner, {});
    await dataSource
      .getRepository(EventEntity)
      .update(event.id, { firstEndsAt: new Date('2099-12-31') });
    const comments = dataSource.getRepository(DiscussionCommentEntity);
    const parent = await comments.save({ eventId: event.id, authorId: author.id, text: 'Parent' });
    const reply = await comments.save({
      eventId: event.id,
      authorId: owner.id,
      parentId: parent.id,
      text: 'Reply'
    });
    const submit = () =>
      api
        .post('/reports')
        .set('X-Test-User', reporter.id)
        .send({ objectType: 'COMMENT', objectId: reply.id, reason: 'SPAM' });
    await comments.update(parent.id, { isHiddenByAdmin: true });
    await submit().expect(404);
    await comments.update(parent.id, { isHiddenByAdmin: false });
    await dataSource.query('INSERT INTO user_blocks(blocker_id,blocked_id) VALUES ($1,$2)', [
      reporter.id,
      author.id
    ]);
    await submit().expect(404);
    await dataSource.query('DELETE FROM user_blocks WHERE blocker_id=$1 AND blocked_id=$2', [
      reporter.id,
      author.id
    ]);
    await submit().expect(201);
  });

  it('rejects reports on profiles unavailable to the reporter', async () => {
    const [reporter, target] = await Promise.all([createUser(), createUser()]);
    const api = createModerationApi([reporter]);
    for (const state of [
      { onboardingCompleted: false },
      { onboardingCompleted: true, status: 'BLOCKED_TEMPORARY' as const },
      { status: 'BLOCKED_PERMANENT' as const }
    ]) {
      await dataSource.getRepository(UserEntity).update(target.id, state);
      await api
        .post('/reports')
        .set('X-Test-User', reporter.id)
        .send({ objectType: 'PROFILE', objectId: target.id, reason: 'SPAM' })
        .expect(404);
    }
  });

  it('records takeover, rejection and edits without sending the digest to clients', async () => {
    const [reporter, target, a, b] = await Promise.all([
      createUser(),
      createUser(),
      createUser(),
      createUser()
    ]);
    const users = dataSource.getRepository(UserEntity);
    await users.update([a.id, b.id], { role: 'ADMIN' });
    const api = createModerationApi([reporter, { ...a, role: 'ADMIN' }, { ...b, role: 'ADMIN' }]);
    const submitted = await api
      .post('/reports')
      .set('X-Test-User', reporter.id)
      .send({ objectType: 'PROFILE', objectId: target.id, reason: 'SPAM' })
      .expect(201);
    const id = submitted.body.data.id;
    const path = '/admin/reports/' + id;
    const inspect = () => api.get(path).set('X-Test-User', a.id).expect(200);
    expect((await inspect()).body.data.contentChanged).toBe(false);
    await users.update(target.id, { bio: 'Edited after submission' });
    const inspected = await inspect();
    expect(inspected.body.data.contentChanged).toBe(true);
    expect(inspected.body.data.report).not.toHaveProperty('targetDigest');
    await api.patch(path).set('X-Test-User', a.id).send({ status: 'IN_PROGRESS' }).expect(200);
    const reject = () => api.patch(path).set('X-Test-User', b.id).send({ status: 'REJECTED' });
    await reject().expect(409);
    await api
      .post(path + '/takeover')
      .set('X-Test-User', b.id)
      .send({ reason: 'Shift change' })
      .expect(200);
    const result = await reject().expect(200);
    expect(result.body.data).toMatchObject({
      assignedModeratorId: b.id,
      resolvedBy: b.id,
      assignedAt: expect.any(String),
      resolvedAt: expect.any(String)
    });
    const logs = await dataSource.getRepository(AuditLogEntity).findBy({ targetId: id });
    expect(logs.map((row) => row.action)).toEqual(
      expect.arrayContaining(['REPORT_REASSIGNED', 'REPORT_REJECTED'])
    );
    expect(logs.map((row) => row.action)).not.toContain('REPORT_RESOLVED');
  });

  it('enforces one open report across direct writers and permits another after closure', async () => {
    const [reporter, target] = await Promise.all([createUser(), createUser()]);
    const insert = () =>
      dataSource.query(
        "INSERT INTO reports(reporter_id,object_type,object_id,reason,text) VALUES ($1,'PROFILE',$2,'SPAM','')",
        [reporter.id, target.id]
      );
    await insert();
    await expect(insert()).rejects.toMatchObject({
      driverError: { constraint: 'uq_reports_active_target' }
    });
    await dataSource.query("UPDATE reports SET status='REJECTED' WHERE reporter_id=$1", [
      reporter.id
    ]);
    await insert();
    await dataSource.query("UPDATE reports SET status='REJECTED' WHERE reporter_id=$1", [
      reporter.id
    ]);
  });

  it('rejects stale administrators before inspecting or changing moderation data', async () => {
    const [organizer, reporter, staff] = await Promise.all([
      createUser(),
      createUser(),
      createUser()
    ]);
    const users = dataSource.getRepository(UserEntity);
    await users.update(staff.id, { role: 'ADMIN' });
    const administrator: AuthUser = { ...staff, role: 'ADMIN' };
    const api = createModerationApi([organizer, reporter, administrator]);
    const event = await publishForFeed(organizer, {});
    const submitted = await api
      .post('/reports')
      .set('X-Test-User', reporter.id)
      .send({ objectType: 'EVENT', objectId: event.id, reason: 'SPAM' })
      .expect(201);
    const reportPath = `/admin/reports/${submitted.body.data.id}`;
    const birthPath = `/admin/users/${organizer.id}/birth-date`;
    await api
      .patch(birthPath)
      .set('X-Test-User', administrator.id)
      .send({ birthDate: '2099-01-01', reason: 'Correction' })
      .expect(400);
    const changes = [
      { role: 'USER' as const },
      { status: 'BLOCKED_PERMANENT' as const },
      { sessionVersion: randomUUID() }
    ];
    for (const change of changes) {
      await users.update(staff.id, {
        role: 'ADMIN',
        status: 'ACTIVE',
        sessionVersion: staff.sessionVersion,
        ...change
      });
      // The test middleware retains the authenticated snapshot, simulating revocation after authentication.
      await api.get('/admin/reports').set('X-Test-User', administrator.id).expect(403);
      await api.get(reportPath).set('X-Test-User', administrator.id).expect(403);
      await api
        .patch(reportPath)
        .set('X-Test-User', administrator.id)
        .send({ status: 'IN_PROGRESS' })
        .expect(403);
      await api
        .patch(`/admin/content/EVENT/${event.id}/visibility`)
        .set('X-Test-User', administrator.id)
        .send({ isHiddenByAdmin: true, reason: 'Review' })
        .expect(403);
      await api
        .patch(`/admin/users/${organizer.id}/status`)
        .set('X-Test-User', administrator.id)
        .send({ status: 'BLOCKED_PERMANENT', reason: 'Review' })
        .expect(403);
      await api
        .patch(birthPath)
        .set('X-Test-User', administrator.id)
        .send({ birthDate: '2001-01-01', reason: 'Correction' })
        .expect(403);
    }
    expect(await users.findOneByOrFail({ id: organizer.id })).toMatchObject({
      status: 'ACTIVE',
      birthDate: organizer.birthDate
    });
    expect(
      await dataSource.getRepository(EventEntity).findOneByOrFail({ id: event.id })
    ).toMatchObject({ isHiddenByAdmin: false });
    expect(await dataSource.getRepository(AuditLogEntity).countBy({ actorId: staff.id })).toBe(0);
  });

  it('enforces the rolling report quota across concurrent submissions', async () => {
    const reporter = await createUser();
    const targets = await Promise.all(Array.from({ length: 11 }, () => createUser()));
    const api = await createListeningModerationApi([reporter]);
    const responses = await Promise.all(
      targets.map((target) =>
        api
          .post('/reports')
          .set('X-Test-User', reporter.id)
          .send({ objectType: 'PROFILE', objectId: target.id, reason: 'SPAM' })
      )
    );
    expect(responses.filter(({ status }) => status === 201)).toHaveLength(10);
    expect(responses.filter(({ status }) => status === 429)).toHaveLength(1);
  });

  it('rolls account changes back when writing the moderation audit fails', async () => {
    const [target, staff] = await Promise.all([createUser(), createUser()]);
    const users = dataSource.getRepository(UserEntity);
    const original = await users.findOneByOrFail({ id: target.id });
    await users.update(staff.id, { role: 'ADMIN' });
    const { api, moderation } = createModerationContext([target, { ...staff, role: 'ADMIN' }]);
    const audit = vi
      .spyOn(moderation.audit, 'log')
      .mockRejectedValueOnce(new Error('Audit unavailable'));
    try {
      await api
        .patch(`/admin/users/${target.id}/status`)
        .set('X-Test-User', staff.id)
        .send({ status: 'BLOCKED_PERMANENT', reason: 'Review' })
        .expect(500);
    } finally {
      audit.mockRestore();
    }
    expect(await users.findOneByOrFail({ id: target.id })).toMatchObject({
      status: 'ACTIVE',
      sessionVersion: original.sessionVersion,
      blockedUntil: null
    });
    expect(
      await dataSource.getRepository(NotificationEntity).countBy({ recipientId: target.id })
    ).toBe(0);
  });

  it('serializes administrators blocking each other without deadlocks', async () => {
    const accounts = await Promise.all([createUser(), createUser()]);
    const users = dataSource.getRepository(UserEntity);
    for (const account of accounts) await users.update(account.id, { role: 'ADMIN' });
    const admins: AuthUser[] = accounts.map((account) => ({ ...account, role: 'ADMIN' }));
    const api = createModerationApi(admins);
    const responses = await Promise.all(
      admins.map((admin, index) =>
        api
          .patch(`/admin/users/${admins[1 - index].id}/status`)
          .set('X-Test-User', admin.id)
          .send({ status: 'BLOCKED_PERMANENT', reason: 'Review' })
      )
    );
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 403]);
  });

  it('moderates reported content and accounts with an audit trail', async () => {
    const [organizer, reporter, staff] = await Promise.all([
      createUser(),
      createUser(),
      createUser()
    ]);
    await dataSource.getRepository(UserEntity).update(staff.id, { role: 'ADMIN' });
    const administrator: AuthUser = { ...staff, role: 'ADMIN' };
    const { api, moderation } = createModerationContext([organizer, reporter, administrator]);
    const event = await publishForFeed(organizer, {});
    const submit = (reason: string) =>
      api
        .post('/reports')
        .set('X-Test-User', reporter.id)
        .send({ objectType: 'EVENT', objectId: event.id, reason });
    await api.get('/admin/reports').set('X-Test-User', reporter.id).expect(403);
    await submit('OTHER').expect(400);
    await api
      .post('/reports')
      .set('X-Test-User', reporter.id)
      .send({ objectType: 'EVENT', objectId: event.id, reason: 'OTHER', text: 'invalid\0text' })
      .expect(400);
    const attempts = await Promise.all([submit('SPAM'), submit('SPAM')]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
    const reportId = attempts.find(({ status }) => status === 201)?.body.data.id;
    expect(reportId).toEqual(expect.any(String));

    const reportPath = `/admin/reports/${reportId}`;
    const transition = (status: string) =>
      api.patch(reportPath).set('X-Test-User', administrator.id).send({ status });
    await transition('RESOLVED').expect(409);
    const started = await transition('IN_PROGRESS').expect(200);
    expect(started.body.data).toMatchObject({ assignedModeratorId: administrator.id });
    const queue = await api
      .get('/admin/reports')
      .set('X-Test-User', administrator.id)
      .query({ status: 'IN_PROGRESS', limit: 1 })
      .expect(200);
    expect(queue.body.data).toMatchObject([{ id: reportId, status: 'IN_PROGRESS' }]);

    const visibilityPath = `/admin/content/EVENT/${event.id}/visibility`;
    const hide = (isHiddenByAdmin: boolean, linkedReportId?: string) =>
      api
        .patch(visibilityPath)
        .set('X-Test-User', administrator.id)
        .send({ isHiddenByAdmin, reason: 'Report investigation', reportId: linkedReportId });
    await hide(true, randomUUID()).expect(404);
    await api.get('/events/' + event.id).expect(200);
    await hide(true, reportId).expect(200);
    await api.get('/events/' + event.id).expect(404);
    await submit('SPAM').expect(404);
    const inspected = await api.get(reportPath).set('X-Test-User', administrator.id).expect(200);
    expect(inspected.body.data.target).toMatchObject({
      id: event.id,
      content: { isHiddenByAdmin: true, title: event.title }
    });
    expect(inspected.body.data.target.content).not.toHaveProperty('onlineUrl');
    expect(inspected.body.data.report).toMatchObject({ status: 'RESOLVED' });
    await hide(true, reportId).expect(200);
    await hide(false).expect(200);
    await hide(true, reportId).expect(409);
    await api.get('/events/' + event.id).expect(200);
    await submit('SPAM').expect(201);
    await dataSource
      .getRepository(UserEntity)
      .update(reporter.id, { sessionVersion: randomUUID() });
    await submit('SPAM').expect(403);

    const statusPath = `/admin/users/${organizer.id}/status`;
    const blockedUntil = new Date(Date.now() + 60_000);
    await api
      .patch(`/admin/users/${administrator.id.toUpperCase()}/status`)
      .set('X-Test-User', administrator.id)
      .send({ status: 'BLOCKED_PERMANENT', reason: 'Self block' })
      .expect(403);
    await api
      .patch('/admin/users/invalid-id/birth-date')
      .set('X-Test-User', administrator.id)
      .send({ birthDate: '2000-02-29', reason: 'Date correction' })
      .expect(400);
    const users = dataSource.getRepository(UserEntity);
    const initialSessionVersion = (await users.findOneByOrFail({ id: organizer.id }))
      .sessionVersion;
    await api
      .patch(statusPath)
      .set('X-Test-User', administrator.id)
      .send({ status: 'BLOCKED_TEMPORARY', reason: 'Report decision', blockedUntil })
      .expect(200);
    const blockedUser = await users.findOneByOrFail({ id: organizer.id });
    expect(blockedUser.sessionVersion).not.toBe(initialSessionVersion);
    expect(blockedUser).toMatchObject({ status: 'BLOCKED_TEMPORARY', blockedUntil });
    await users.update(organizer.id, { blockedUntil: new Date(Date.now() - 1) });
    const stop = moderation.startBlockExpiryWorker();
    await stop();
    expect(
      await dataSource.getRepository(AuditLogEntity).findOneBy({
        targetId: organizer.id,
        action: 'USER_BLOCK_EXPIRED'
      })
    ).toMatchObject({
      actorType: 'SYSTEM',
      actorId: null,
      beforeState: { status: 'BLOCKED_TEMPORARY' }
    });
    const unblockedUser = await users.findOneByOrFail({ id: organizer.id });
    expect(unblockedUser).toMatchObject({ status: 'ACTIVE', blockedUntil: null });
    expect(unblockedUser.sessionVersion).not.toBe(blockedUser.sessionVersion);
    expect(
      await dataSource.getRepository(NotificationEntity).countBy({
        recipientId: organizer.id,
        type: 'ACCOUNT_STATUS_CHANGED'
      })
    ).toBe(2);
    const audit = await dataSource
      .getRepository(AuditLogEntity)
      .findBy({ actorId: administrator.id });
    expect(audit.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        'REPORT_STARTED',
        'REPORT_TARGET_VIEWED',
        'REPORT_RESOLVED',
        'CONTENT_HIDDEN',
        'CONTENT_RESTORED',
        'USER_BLOCKED'
      ])
    );
  });
});
