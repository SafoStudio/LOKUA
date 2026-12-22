import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/common/index.js';
import { errorHandler } from '../../src/middlewares/index.js';
import type {
  NotificationReader,
  NotificationRecord
} from '../../src/modules/notifications/index.js';
import { createNotificationsRouter } from '../../src/modules/notifications/presentation/http/notifications.routes.js';
import { createMockAuthUser } from '../fixtures/users.fixture.js';

const user = createMockAuthUser({ id: randomUUID() });
const notice = (overrides: Partial<NotificationRecord> = {}): NotificationRecord => ({
  id: randomUUID(),
  type: 'NEW_APPLICATION',
  targetType: 'EVENT',
  targetId: randomUUID(),
  eventSlug: 'event',
  title: 'Application',
  message: 'New application',
  isRead: false,
  createdAt: new Date(),
  ...overrides
});

function createTestApi() {
  const store = {
    list: vi.fn<NotificationReader['list']>().mockResolvedValue([]),
    countUnread: vi.fn<NotificationReader['countUnread']>().mockResolvedValue(0),
    getPreferences: vi
      .fn<NotificationReader['getPreferences']>()
      .mockResolvedValue({ emailEnabled: true }),
    setPreferences: vi
      .fn<NotificationReader['setPreferences']>()
      .mockResolvedValue({ emailEnabled: false }),
    markRead: vi.fn<NotificationReader['markRead']>().mockResolvedValue(true)
  };
  const app = express();
  app.use(express.json());
  app.use(
    '/notifications',
    createNotificationsRouter((req, _res, next) => {
      if (!req.get('X-Test-User')) return next(new AppError('Authentication required', 401));
      req.user = user;
      next();
    }, store)
  );
  app.use(errorHandler);
  return { api: request(app), store };
}

describe('notifications HTTP API', () => {
  it.each([
    ['get', '/notifications'],
    ['get', '/notifications/preferences'],
    ['patch', '/notifications/preferences'],
    ['patch', `/notifications/${randomUUID()}/read`]
  ] as const)('requires authentication for %s %s', async (method, path) => {
    const { api, store } = createTestApi();
    await api[method](path).send({ emailEnabled: false }).expect(401);
    for (const operation of Object.values(store)) expect(operation).not.toHaveBeenCalled();
  });

  it('returns only a page and counts unread notices independently of pagination', async () => {
    const { api, store } = createTestApi();
    const first = notice();
    store.list.mockResolvedValue([first, notice()]);
    store.countUnread.mockResolvedValue(12);
    const cursor = randomUUID();
    const response = await api
      .get('/notifications')
      .set('X-Test-User', user.id)
      .query({ limit: 1, cursor })
      .expect(200);
    expect(response.body).toEqual({
      data: [{ ...first, createdAt: first.createdAt.toISOString() }],
      unreadCount: 12,
      pagination: { hasMore: true, nextCursor: first.id }
    });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(store.list).toHaveBeenCalledWith(user.id, 2, cursor);
    expect(store.countUnread).toHaveBeenCalledWith(user.id);
  });

  it('uses the default limit and ends pagination for an empty inbox', async () => {
    const { api, store } = createTestApi();
    const response = await api.get('/notifications').set('X-Test-User', user.id).expect(200);
    expect(response.body).toEqual({
      data: [],
      unreadCount: 0,
      pagination: { hasMore: false, nextCursor: null }
    });
    expect(store.list).toHaveBeenCalledWith(user.id, 21, undefined);
  });

  it('accepts the maximum limit', async () => {
    const { api, store } = createTestApi();
    await api.get('/notifications').set('X-Test-User', user.id).query({ limit: 50 }).expect(200);
    expect(store.list).toHaveBeenCalledWith(user.id, 51, undefined);
  });

  it.each([
    { limit: 0 },
    { limit: 51 },
    { limit: -1 },
    { limit: 1.5 },
    { limit: 'bad' },
    { cursor: 'bad' }
  ])('rejects invalid pagination %j before querying the inbox', async (query) => {
    const { api, store } = createTestApi();
    await api.get('/notifications').set('X-Test-User', user.id).query(query).expect(400);
    expect(store.list).not.toHaveBeenCalled();
    expect(store.countUnread).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { emailEnabled: 'false' },
    { emailEnabled: null },
    { emailEnabled: 0 },
    { emailEnabled: true, extra: 1 }
  ])('rejects invalid preferences %j', async (body) => {
    const { api, store } = createTestApi();
    await api
      .patch('/notifications/preferences')
      .set('X-Test-User', user.id)
      .send(body)
      .expect(400);
    expect(store.setPreferences).not.toHaveBeenCalled();
  });

  it('returns the persisted preferences rather than echoing the input', async () => {
    const { api, store } = createTestApi();
    store.setPreferences.mockResolvedValue({ emailEnabled: true });
    const response = await api
      .patch('/notifications/preferences')
      .set('X-Test-User', user.id)
      .send({ emailEnabled: false })
      .expect(200);
    expect(store.setPreferences).toHaveBeenCalledWith(user.id, false);
    expect(response.body).toEqual({ data: { emailEnabled: true } });
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('reads preferences and reports a missing account for both operations', async () => {
    const { api, store } = createTestApi();
    expect(
      (await api.get('/notifications/preferences').set('X-Test-User', user.id).expect(200)).body
    ).toEqual({ data: { emailEnabled: true } });
    store.getPreferences.mockResolvedValue(undefined);
    store.setPreferences.mockResolvedValue(undefined);
    await api.get('/notifications/preferences').set('X-Test-User', user.id).expect(404);
    await api
      .patch('/notifications/preferences')
      .set('X-Test-User', user.id)
      .send({ emailEnabled: true })
      .expect(404);
  });

  it('marks a notice read for the authenticated recipient and returns 404 when unavailable', async () => {
    const { api, store } = createTestApi();
    const id = randomUUID();
    await api.patch(`/notifications/${id}/read`).set('X-Test-User', user.id).expect(204);
    expect(store.markRead).toHaveBeenCalledWith(user.id, id);
    store.markRead.mockResolvedValue(false);
    await api.patch(`/notifications/${id}/read`).set('X-Test-User', user.id).expect(404);
    await api.patch('/notifications/invalid/read').set('X-Test-User', user.id).expect(400);
    expect(store.markRead).toHaveBeenCalledTimes(2);
  });
});
