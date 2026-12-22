import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { api, ApiError } from '../src/shared/api/request.ts';
import { mapFilters } from '../src/modules/events/api/map-filters.ts';
import { endpoints } from '../src/shared/api/backend/endpoints.ts';
import { eventReturnReference } from '../src/modules/events/api/event-link.ts';

test('event return destinations accept slugs and legacy UUIDs without allowing external redirects', () => {
  for (const reference of ['festival-muzyki-2025', '75f20281-31c1-40db-ae30-7f3b6dfcc710']) {
    assert.equal(eventReturnReference('/events/' + reference), reference);
    assert.equal(eventReturnReference('/events/' + reference + '#participation'), reference);
  }
  for (const invalid of [
    'https://example.com/events/festival',
    '//example.com',
    '/events/%2f%2fexample.com',
    '/events/festival?next=https://example.com',
    '/events/festival#other',
    '/events/festival\n',
    '/events/' + 'a'.repeat(161),
    '/events/new#participation',
    '/events/map',
    '/events/me'
  ]) {
    assert.equal(eventReturnReference(invalid), null, invalid);
  }
});

test('the web route registry matches the paths published by the backend', async () => {
  const directory = new URL('../../api/docs/openapi/paths/', import.meta.url);
  const files = (await readdir(directory)).filter((name) => name.endsWith('.yaml'));
  const documents = await Promise.all(
    files.map((name) => readFile(new URL(name, directory), 'utf8'))
  );
  const documented = documents.flatMap((doc) =>
    Array.from(doc.matchAll(/^(\/[^:\r\n]+):\s*$/gm), (match) => match[1])
  );
  assert.deepEqual(Object.values(endpoints).flatMap(Object.values).sort(), documented.sort());
});

test('requesting an enrollment code accepts the empty 202 from the API', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(path, endpoints.auth.authPasskeyRegistrationEmailCode);
    assert.equal(options.method, 'POST');
    return new Response(null, { status: 202 });
  });
  assert.equal(await api(endpoints.auth.authPasskeyRegistrationEmailCode, 'POST'), undefined);
});

test('map requests preserve event filters and omit feed pagination and precise search origin', () => {
  const filters = mapFilters(
    'cityId=old&sort=DISTANCE&latitude=50&longitude=30&format=OFFLINE&freeOnly=true&search=кава&cursor=list',
    'selected'
  );
  assert.deepEqual(Object.fromEntries(filters), {
    cityId: 'selected',
    format: 'OFFLINE',
    freeOnly: 'true',
    search: 'кава'
  });
  assert.equal(mapFilters('view=CATALOG').toString(), '');
});

test('concurrent member requests share one refresh and retry the original method and body', async (t) => {
  let release;
  const refreshed = new Promise((resolve) => {
    release = resolve;
  });
  const calls = [];
  const attempts = new Map();
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, ...options });
    if (path === endpoints.auth.authRefresh) {
      await refreshed;
      return Response.json({});
    }
    const count = attempts.get(path) ?? 0;
    attempts.set(path, count + 1);
    return count ? new Response(null, { status: 204 }) : new Response(null, { status: 401 });
  });
  const paths = ['one', 'two'].map((id) =>
    endpoints.notifications.notificationsByIdRead.replace('{id}', id)
  );
  const requests = paths.map((path) => api(path, 'PATCH'));
  await new Promise((resolve) => setImmediate(resolve));
  release();
  assert.deepEqual(await Promise.all(requests), [undefined, undefined]);
  assert.equal(calls.filter((call) => call.path === endpoints.auth.authRefresh).length, 1);
  for (const call of calls) {
    assert.equal(call.cache, 'no-store');
    assert.equal(call.credentials, 'same-origin');
  }
  for (const path of paths) {
    const writes = calls.filter((call) => call.path === path);
    assert.equal(writes.length, 2);
    for (const call of writes) {
      assert.equal(call.method, 'PATCH');
      assert.equal(call.body, undefined);
      assert.equal(call.credentials, 'same-origin');
    }
  }
});

test('a failed refresh expires the session and preserves the original authorization error', async (t) => {
  const target = new EventTarget();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: target });
  t.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else delete globalThis.window;
  });
  let expired = 0;
  target.addEventListener('lokua:session-expired', () => expired++);
  t.mock.method(globalThis, 'fetch', async (_path, options) => {
    assert.equal(options.cache, 'no-store');
    assert.equal(options.credentials, 'same-origin');
    return Response.json({ message: 'Authentication required' }, { status: 401 });
  });
  await assert.rejects(api('/api/v1/users/me/profile'), (error) => error instanceof ApiError && error.status === 401);
  assert.equal(expired, 1);
});

test('moderation mutations send JSON and preserve API errors for the UI', async (t) => {
  const body = { status: 'IN_PROGRESS' };
  const path = endpoints.moderation.adminReportsById.replace('{id}', 'report');
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, path);
    assert.equal(options.method, 'PATCH');
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(options.body), body);
    return Response.json({ message: 'Report already assigned', code: 'CONFLICT' }, { status: 409 });
  });
  await assert.rejects(
    api(path, 'PATCH', body),
    (error) => error instanceof ApiError && error.status === 409 && error.code === 'CONFLICT'
  );
});
