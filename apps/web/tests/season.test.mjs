import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSeasonPreference, resolveSeason, seasonFor, watchSeason } from '../src/shared/styles/season.ts';

test('manual season cookie overrides the calendar, while invalid values fall back to auto', () => {
  const summer = new Date(2028, 6, 1);
  for (const season of ['winter', 'spring', 'summer', 'autumn']) {
    assert.equal(resolveSeason(parseSeasonPreference(season), summer), season);
  }
  for (const value of [undefined, null, '', 'unknown', 'auto']) {
    assert.equal(resolveSeason(parseSeasonPreference(value), summer), 'summer');
  }
  assert.equal(seasonFor(new Date(NaN)), 'winter');
});

test('local calendar months map to four meteorological seasons', () => {
  const months = [
    'winter',
    'winter',
    'spring',
    'spring',
    'spring',
    'summer',
    'summer',
    'summer',
    'autumn',
    'autumn',
    'autumn',
    'winter'
  ];
  for (const [month, season] of months.entries()) {
    assert.equal(seasonFor(new Date(2028, month, 1)), season);
    assert.equal(seasonFor(new Date(2028, month + 1, 0, 23, 59)), season);
  }
});

test('switches at local midnight, resyncs on wake and cleans up', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date(2028, 1, 29, 23, 59, 59) });
  const tab = new EventTarget();
  Object.defineProperty(globalThis, 'document', { configurable: true, value: tab });
  t.after(() => {
    delete globalThis.document;
  });
  const seen = [];
  const stop = watchSeason((season) => seen.push(season));
  t.mock.timers.tick(1000);
  assert.deepEqual(seen, ['winter', 'spring']);
  t.mock.timers.setTime(new Date(2028, 6, 1).getTime());
  tab.dispatchEvent(new Event('visibilitychange'));
  stop();
  tab.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(86400000);
  assert.deepEqual(seen, ['winter', 'spring', 'summer']);
});
