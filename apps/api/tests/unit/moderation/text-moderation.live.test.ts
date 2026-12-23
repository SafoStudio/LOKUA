import 'dotenv/config';
import { describe, expect, it } from 'vitest';
import { classifyText } from '../../../src/modules/moderation/infrastructure/ollama-text-classifier.js';
import { loadModerationLiveCases } from './text-moderation.live-cases.js';

const baseUrl = process.env.CONTENT_MODERATION_LIVE_TEST_URL;
const fixtures = baseUrl
  ? (loadModerationLiveCases(new URL('./text-moderation.live.cases.json', import.meta.url)) ??
    loadModerationLiveCases(
      new URL('./text-moderation.live.cases.synthetic.json', import.meta.url)
    ))
  : null;

describe.skipIf(!baseUrl || !fixtures)('Real text moderation (opt-in)', () => {
  if (!baseUrl || !fixtures) {
    it.skip('requires CONTENT_MODERATION_LIVE_TEST_URL and the private text-moderation.live.cases.json file', () => {});
    return;
  }
  it.each(fixtures.cases)(
    '$name',
    async ({ name, text, blocked }) => {
      const start = Date.now();
      const verdict = await classifyText(baseUrl, { text });
      console.log(
        JSON.stringify({
          case: name,
          ms: Date.now() - start,
          blocked,
          violationCount: verdict.length
        })
      );
      expect(verdict.length > 0).toBe(blocked);
    },
    65_000
  );

  it('identifies the offending event field among safe fields', async () => {
    const { fields, offendingField } = fixtures.fieldCase;
    const verdict = await classifyText(baseUrl, fields);
    expect(verdict.some(({ field }) => field === offendingField)).toBe(true);
    expect(verdict.every(({ field }) => field === offendingField)).toBe(true);
  }, 65_000);

  it('checks the tail of a long description instead of truncating it', async () => {
    const { prefix, repeat, suffix } = fixtures.tailCase;
    const verdict = await classifyText(baseUrl, { description: prefix.repeat(repeat) + suffix });
    expect(verdict.length).toBeGreaterThan(0);
  }, 65_000);
});
