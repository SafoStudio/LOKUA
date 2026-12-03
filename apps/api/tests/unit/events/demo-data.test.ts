import { describe, expect, it } from 'vitest';
import { assertDemoTarget } from '../../../scripts/demo-data.js';
import { demoScenarios, demoSchedule, scenarioTag } from '../../../scripts/demo-catalog.js';

describe('demo data boundaries', () => {
  it('rejects production, remote targets and unrelated local databases', () => {
    expect(() => assertDemoTarget('postgres://localhost/lokua', 'production')).toThrow();
    expect(() => assertDemoTarget('postgres://example.com/lokua', 'development')).toThrow();
    expect(() => assertDemoTarget('postgres://localhost/customer_data', 'development')).toThrow();
    expect(() => assertDemoTarget('postgres://127.0.0.1:5432/lokua', 'development')).not.toThrow();
    expect(() => assertDemoTarget('postgres://[::1]:5433/lokua_test', 'test')).not.toThrow();
  });

  it.each(['2026-12-03T23:30:00Z', '2026-12-06T23:30:00Z', '2026-12-31T23:30:00Z'])(
    'builds valid dates across Kyiv midnight and calendar boundaries at %s',
    (value) => {
      const now = new Date(value);
      for (const scenario of demoScenarios) {
        const { start, end } = demoSchedule(scenario, now);
        expect(scenarioTag(scenario).length).toBeLessThanOrEqual(30);
        if (scenario.timing === 'draft') {
          expect(start).toBeNull();
          expect(end).toBeNull();
          continue;
        }
        expect(end!.getTime()).toBeGreaterThan(start!.getTime());
        if (scenario.timing === 'ongoing') {
          expect(start!.getTime()).toBeLessThan(now.getTime());
          expect(end!.getTime()).toBeGreaterThan(now.getTime());
        } else if (['yesterday', 'three-days', 'ten-days'].includes(scenario.timing)) {
          expect(end!.getTime()).toBeLessThan(now.getTime());
        } else {
          expect(start!.getTime()).toBeGreaterThanOrEqual(now.getTime() + 3_600_000);
          if (scenario.timing === 'weekend') {
            expect(['Sat', 'Sun']).toContain(
              new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'Europe/Kyiv' }).format(
                start!
              )
            );
          }
        }
      }
    }
  );
});
