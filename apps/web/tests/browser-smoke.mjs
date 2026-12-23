import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const base = process.env.BROWSER_SMOKE_URL ?? 'http://localhost:5173';
const executable = process.env.BROWSER_SMOKE_EXECUTABLE;
if (!executable) throw new Error('Set BROWSER_SMOKE_EXECUTABLE to Chrome or Edge');
const profile = await mkdtemp(resolve('.next', 'browser-smoke-'));
const browser = spawn(executable, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'
], { stdio: 'ignore', windowsHide: true });

async function until(read, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await read();
      if (value) return value;
    } catch { /* Browser startup and navigation can briefly interrupt CDP. */ }
    await delay(100);
  }
  throw new Error('Browser check timed out');
}

let socket;
try {
  const port = await until(async () => Number((await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]));
  const target = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((response) => response.json());
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', fail, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const callback = pending.get(message.id);
    if (callback) {
      pending.delete(message.id);
      callback(message);
    }
  });
  function command(method, params = {}) {
    return new Promise((done, fail) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        fail(new Error(`CDP timeout: ${method}`));
      }, 20_000);
      pending.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) fail(new Error(message.error.message));
        else done(message.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }
  await command('Page.enable');
  await command('Page.bringToFront');
  await command('Network.enable');
  await command('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.smokeLcp = 0;
    new PerformanceObserver((list) => {
      window.smokeLcp = list.getEntries().at(-1)?.startTime ?? 0;
    }).observe({type:'largest-contentful-paint', buffered:true});
  ` });
  const results = [];
  for (const width of [360, 768, 1440]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const season of ['winter', 'spring', 'summer', 'autumn']) {
      await command('Network.setCookie', { name: 'lokua-season', value: season, url: base });
      for (const path of ['/', '/login', '/register']) {
        const url = new URL(path, base).href;
        await command('Page.navigate', { url });
        await until(() => evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete' && !!document.querySelector('main')`));
        await delay(350);
        await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        const result = await evaluate(`({
          season: document.documentElement.dataset.season,
          language: document.documentElement.lang,
          viewport: innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          heading: !!document.querySelector('h1'),
          skipLink: !!document.querySelector('a[href="#main-content"]'),
          skipFocused: document.activeElement?.matches('a[href="#main-content"]'),
          unlabeledFields: [...document.querySelectorAll('input:not([type=hidden]), select, textarea')]
            .filter((field) => field.getClientRects().length && !field.labels?.length && !field.getAttribute('aria-label') && !field.getAttribute('aria-labelledby')).length,
          lcp: Math.round(window.smokeLcp || 0)
        })`);
        results.push({ width, season, path, ...result });
        assert.equal(result.season, season);
        assert.equal(result.language, 'uk');
        assert.ok(result.heading && result.skipLink, `${path}: missing heading or skip link`);
        assert.ok(result.skipFocused, `${path}: skip link is not first in keyboard navigation`);
        assert.equal(result.unlabeledFields, 0, `${path}: visible form fields lack labels`);
        assert.ok(result.scrollWidth <= result.viewport + 1, `${path}: overflow at ${width}px (${season})`);
      }
    }
  }
  console.log(JSON.stringify(results, null, 2));
  console.log(`Passed ${results.length} browser route/viewport/theme checks.`);
} finally {
  socket?.close();
  browser.kill();
}
