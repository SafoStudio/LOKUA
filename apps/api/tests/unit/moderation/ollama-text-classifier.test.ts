import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  classifyText,
  moderationBatches
} from '../../../src/modules/moderation/infrastructure/ollama-text-classifier.js';

afterEach(() => vi.unstubAllGlobals());
function reply(violations: unknown) {
  return Response.json({
    done: true,
    done_reason: 'stop',
    message: { content: JSON.stringify({ violations }) }
  });
}

describe('Ollama moderation protocol', () => {
  it('checks all long text with overlapping bounded batches and never truncates the tail', async () => {
    const text = 'а'.repeat(3000) + 'TAIL';
    const batches = moderationBatches({ title: 'Title', description: text, tags: 'tag' });
    expect(batches.every((batch) => Object.values(batch).join('').length <= 1000)).toBe(true);
    expect(batches.some((batch) => batch.description?.endsWith('TAIL'))).toBe(true);
    const parts = batches.flatMap((batch) => (batch.description ? [batch.description] : []));
    expect(parts[0].slice(-200)).toBe(parts[1].slice(0, 200));
    const fetch = vi.fn().mockImplementation(async () => reply([]));
    vi.stubGlobal('fetch', fetch);
    await expect(classifyText('http://ollama.test', { text })).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it.each([
    () => new Response('{}', { headers: { 'content-type': 'text/html' } }),
    () => new Response(null, { status: 307, headers: { location: 'https://example.test' } }),
    () =>
      Response.json({
        done: true,
        done_reason: 'stop',
        message: { content: ' '.repeat(17000) + '{"violations":[]}' }
      }),
    () =>
      Response.json({
        done: true,
        done_reason: 'stop',
        message: { content: '{"violations":[]}' },
        padding: 'x'.repeat(131072)
      }),
    () => new Response('{', { headers: { 'content-type': 'application/json' } })
  ])('rejects unsafe provider responses (%#)', async (build) => {
    const fetch = vi.fn().mockResolvedValue(build());
    vi.stubGlobal('fetch', fetch);
    await expect(classifyText('http://ollama.test', { text: 'private' })).rejects.toMatchObject({
      statusCode: 503
    });
    expect(fetch.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
  });

  it('returns only source-backed rule/field pairs and keeps quotes private', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(reply([{ field: 'text', rule: 'PROFANITY', quote: 'bad text' }]))
    );
    await expect(classifyText('http://ollama.test', { text: 'bad text' })).resolves.toEqual([
      { field: 'text', rule: 'PROFANITY' }
    ]);
  });

  it('attributes an exact quote to its unique source field when the model names the wrong field', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(reply([{ field: 'title', rule: 'PROFANITY', quote: 'bad text' }]))
    );
    await expect(
      classifyText('http://ollama.test', {
        title: 'Safe title',
        description: 'bad text'
      })
    ).resolves.toEqual([{ field: 'description', rule: 'PROFANITY' }]);
  });

  it.each([
    [{ field: 'text', rule: 'PROFANITY', quote: 'invented' }],
    [{ field: 'other', rule: 'HATE', quote: 'Hello' }],
    [{ field: 'text', rule: 'RELIGION', quote: 'Hello' }]
  ])('fails closed for invalid or invented model evidence: %j', async (violation) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply([violation])));
    await expect(classifyText('http://ollama.test', { text: 'Hello' })).rejects.toMatchObject({
      statusCode: 503
    });
  });

  it('fails closed on an HTTP error or a truncated completion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    await expect(classifyText('http://ollama.test', { text: 'Hello' })).rejects.toMatchObject({
      statusCode: 503
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          done: true,
          done_reason: 'length',
          message: { content: '{"violations":[]}' }
        })
      )
    );
    await expect(classifyText('http://ollama.test', { text: 'Hello' })).rejects.toMatchObject({
      statusCode: 503
    });
  });
});
