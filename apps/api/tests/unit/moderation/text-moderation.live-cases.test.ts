import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { loadModerationLiveCases } from './text-moderation.live-cases.js';

const directory = mkdtempSync(join(tmpdir(), 'lokua-moderation-cases-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

describe('private moderation fixture loading', () => {
  it('returns null when the optional local file is missing', () => {
    expect(loadModerationLiveCases(pathToFileURL(join(directory, 'missing.json')))).toBeNull();
  });
  it('accepts the documented safe example structure', () => {
    const result = loadModerationLiveCases(
      new URL('./text-moderation.live.cases.example.json', import.meta.url)
    );
    expect(result?.cases).toHaveLength(2);
    expect(result?.fieldCase.offendingField).toBe('description');
  });
  it.each(['{"private-value":', '{"cases": "private-value"}'])(
    'does not expose malformed input in errors',
    (source) => {
      const path = pathToFileURL(join(directory, 'invalid.json'));
      writeFileSync(path, source);
      expect(() => loadModerationLiveCases(path)).toThrow(
        /^Invalid private moderation cases file\. Check its structure against the example JSON\.$/
      );
    }
  );
});
