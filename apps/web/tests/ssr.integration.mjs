import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { category, city, event, eventDetail, feedPage, privateAddress, privateMeeting, secondEvent } from './fixtures/events.mjs';

const require = createRequire(import.meta.url);
const web = fileURLToPath(new URL('../', import.meta.url));
const siteUrl = 'https://lokua.example.test';
const crawler = 'facebookexternalhit/1.1';
const calls = [];
let detailRevision = 1;
let backend;
let frontend;
let origin;
let output = '';
let startupError;

function count(path) {
  return calls.filter((call) => call.path === path).length;
}

function mockResponse(req, res) {
  const url = new URL(req.url, 'http://127.0.0.1');
  calls.push({ path: url.pathname + url.search, cookie: req.headers.cookie, authorization: req.headers.authorization });
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' });
    res.end(JSON.stringify(data));
  };
  if (url.pathname === '/api/v1/events') {
    if (url.searchParams.get('view') === 'CATALOG') {
      return url.searchParams.get('cursor') === 'second-page'
        ? send(200, feedPage([secondEvent]))
        : send(200, feedPage([event], 'second-page'));
    }
    return send(200, feedPage([event, secondEvent]));
  }
  if (url.pathname === `/api/v1/events/${event.slug}` || url.pathname === `/api/v1/events/${event.id}`) {
    return send(200, { data: { ...eventDetail, title: `${event.title} revision ${detailRevision}` } });
  }
  if (url.pathname === '/api/v1/dictionaries/cities') return send(200, { data: [city] });
  if (url.pathname === '/api/v1/dictionaries/categories') return send(200, { data: [category] });
  if (url.pathname.startsWith('/api/v1/auth/')) return send(401, { message: 'Authentication required' });
  return send(404, { message: 'Not found' });
}

async function awaitFrontend() {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (startupError) throw startupError;
    if (frontend.exitCode !== null) throw new Error(`Next.js exited:\n${output}`);
    const match = /Local:\s+http:\/\/127\.0\.0\.1:(\d+)/.exec(output);
    if (match) {
      const url = `http://127.0.0.1:${match[1]}`;
      const ready = await fetch(`${url}/terms`, { signal: AbortSignal.timeout(2000) }).catch(() => null);
      if (ready?.ok) {
        await ready.text();
        return url;
      }
    }
    await delay(100);
  }
  throw new Error(`Next.js did not start:\n${output}`);
}

before(async () => {
  backend = createServer(mockResponse).listen(0, '127.0.0.1');
  await once(backend, 'listening');
  const apiOrigin = `http://127.0.0.1:${backend.address().port}`;
  frontend = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '0'], {
    cwd: web,
    env: { ...process.env, API_ORIGIN: apiOrigin, SITE_URL: siteUrl, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  frontend.stdout.on('data', (chunk) => { output += chunk.toString(); });
  frontend.stderr.on('data', (chunk) => { output += chunk.toString(); });
  frontend.on('error', (error) => { startupError = error; });
  origin = await awaitFrontend();
}, { timeout: 30000 });

after(async () => {
  if (frontend?.pid && frontend.exitCode === null && frontend.signalCode === null) {
    const exited = once(frontend, 'exit');
    frontend.kill();
    await exited;
  }
  if (backend) {
    backend.closeAllConnections();
    await new Promise((resolve) => backend.close(resolve));
  }
});

async function readPage(path, cookie = '') {
  const response = await fetch(origin + path, {
    headers: { 'User-Agent': crawler, Cookie: cookie },
    redirect: 'manual',
    signal: AbortSignal.timeout(10000)
  });
  const html = await response.text();
  return { response, html, markup: html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '') };
}

test('public home renders event cards in HTML and shares only anonymous data cache', async () => {
  const first = await readPage('/', 'lokua-season=spring; accessToken=first-private-session');
  const second = await readPage('/', 'lokua-season=autumn; accessToken=second-private-session');
  for (const page of [first, second]) {
    assert.equal(page.response.status, 200);
    assert.match(page.markup, /<h3[^>]*>SSR public event<\/h3>/);
    assert.match(page.markup, /<h3[^>]*>SSR second event<\/h3>/);
    assert.match(page.response.headers.get('cache-control'), /no-store/i);
    assert.ok(/rel="canonical" href="https:\/\/lokua\.example\.test\/?"/.test(page.markup), 'Home canonical URL');
    assert.ok(!/<div hidden id="S:\d+"><main/.test(page.markup), 'Public content should not require a streaming fallback swap');
  }
  assert.match(first.markup, /data-season="spring"/);
  assert.match(second.markup, /data-season="autumn"/);
  assert.equal(count('/api/v1/events?limit=5&view=FEATURED'), 1);
  assert.equal(count('/api/v1/events?limit=6'), 1);
  assert.equal(count('/api/v1/dictionaries/cities'), 1);
  assert.ok(calls.every((call) => !call.cookie && !call.authorization));
});

test('event detail is server rendered, deduplicated within a request and freshly fetched on the next one', async () => {
  const path = `/events/${event.slug}`;
  const first = await readPage(path, 'lokua-season=summer; accessToken=private-session');
  detailRevision = 2;
  const second = await readPage(path);
  assert.equal(first.response.status, 200);
  assert.equal(second.response.status, 200);
  assert.match(first.markup, /<h1[^>]*>SSR public event revision 1<\/h1>/);
  assert.match(second.markup, /<h1[^>]*>SSR public event revision 2<\/h1>/);
  assert.match(second.markup, /SSR Test City/);
  assert.match(second.markup, /SSR Test Category/);
  assert.match(second.markup, /rel="canonical" href="https:\/\/lokua\.example\.test\/events\/ssr-public-event"/);
  for (const page of [first, second]) {
    assert.ok(!page.html.includes(privateAddress));
    assert.ok(!page.html.includes(privateMeeting));
    assert.match(page.response.headers.get('cache-control'), /no-store/i);
  }
  assert.equal(count(`/api/v1/events/${event.slug}`), 2);
  assert.equal(count('/api/v1/dictionaries/categories'), 1);
  assert.equal(count('/api/v1/dictionaries/cities'), 1);
  assert.ok(calls.every((call) => !call.cookie && !call.authorization));
});

test('legacy event identifier redirects to its canonical slug and unavailable events are non-indexable', async () => {
  const old = await readPage(`/events/${event.id}`);
  assert.equal(old.response.status, 308, old.markup.slice(0, 500));
  assert.equal(old.response.headers.get('location'), `/events/${event.slug}`);
  const unavailable = await readPage('/events/ssr-missing-event');
  assert.match(unavailable.markup, /name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(unavailable.markup, /SSR public event revision/);
});

test('sitemap loads all public catalog pages and reuses their data cache', async () => {
  const first = await readPage('/sitemap.xml');
  const second = await readPage('/sitemap.xml');
  assert.equal(first.response.status, 200);
  assert.equal(second.response.status, 200);
  assert.match(first.html, /<loc>https:\/\/lokua\.example\.test\/events\/ssr-public-event<\/loc>/);
  assert.match(first.html, /<loc>https:\/\/lokua\.example\.test\/events\/ssr-second-event<\/loc>/);
  assert.doesNotMatch(first.html, /\/account|\/admin|\/login/);
  assert.equal(first.html, second.html);
  assert.equal(count('/api/v1/events?limit=50&view=CATALOG'), 1);
  assert.equal(count('/api/v1/events?limit=50&view=CATALOG&cursor=second-page'), 1);
});

test('authentication screens are server rendered and private routes expose no member data', async () => {
  const login = await readPage('/login?next=%2Fevents%2Fssr-public-event');
  const register = await readPage('/register');
  const profile = await readPage('/account/profile', 'accessToken=private-session');
  assert.match(login.markup, /<h1[^>]*>Вхід до LOKUA<\/h1>/);
  assert.match(login.markup, /Увійти з ключем доступу/);
  assert.match(register.markup, /<h1[^>]*>Створити акаунт<\/h1>/);
  assert.match(register.markup, /Продовжити через пошту/);
  assert.match(profile.markup, /<h1[^>]*>Редагувати профіль<\/h1>/);
  for (const page of [login, register, profile]) {
    assert.equal(page.response.status, 200);
    assert.match(page.markup, /name="robots" content="noindex, nofollow"/);
    assert.match(page.response.headers.get('cache-control'), /no-store/i);
  }
  assert.equal(count('/api/v1/auth/me'), 0);
  assert.ok(calls.every((call) => !call.cookie && !call.authorization));
});
