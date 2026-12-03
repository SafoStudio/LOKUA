import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateEventDraft } from '../../../src/modules/assistant/ollama-event-draft.js';

const validFields = {
  title: 'Книжковий клуб',
  description: 'Зустріч для читачів.',
  categoryName: 'Книги',
  formatEvidence: null,
  capacityEvidence: null,
  participationEvidence: 'вільний запис',
  ageEvidence: '18+',
  priceEvidence: 'Безкоштовно',
  itemsToBring: null,
  when: 'в суботу',
  where: 'у Києві'
};

const categories = [{ slug: 'books', name: 'Книги' }];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Ollama event draft generation', () => {
  it('uses a bounded structured generation request and normalizes safe hints', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        done: true,
        done_reason: 'stop',
        message: { content: JSON.stringify(validFields) }
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await generateEventDraft(
      'http://ollama.test',
      'Книжковий клуб у Києві, зустріч в суботу, безкоштовно, вільний запис, 18+',
      categories
    );

    const requestBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(requestBody.options).toMatchObject({
      temperature: 0,
      num_ctx: 4096,
      num_predict: 512
    });
    expect(requestBody.stream).toBe(false);
    expect(JSON.stringify(requestBody.format)).toContain('"minLength":5');
    expect(result).toMatchObject({
      isFree: true,
      priceText: null,
      when: 'в суботу',
      where: 'у Києві'
    });
    expect(result).not.toHaveProperty('priceEvidence');
    expect(result).not.toHaveProperty('categoryName');
  });

  it('drops date and location hints that are not quoted from the input', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          done: true,
          done_reason: 'stop',
          message: {
            content: JSON.stringify({ ...validFields, when: 'у неділю', where: 'у Львові' })
          }
        })
      )
    );

    const result = await generateEventDraft('http://ollama.test', 'Книжковий клуб', categories);
    expect(result.when).toBeNull();
    expect(result.where).toBeNull();
  });

  it('maps invalid structured model output to 502', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ done: true, done_reason: 'stop', message: { content: '{invalid json' } })
        )
    );

    await expect(
      generateEventDraft('http://ollama.test', 'Meetup', categories)
    ).rejects.toMatchObject({ statusCode: 502 });
  });

  it('drops unsupported suggestions even when the model supplies well-formed evidence', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          done: true,
          done_reason: 'stop',
          message: {
            content: JSON.stringify({
              ...validFields,
              formatEvidence: 'онлайн',
              capacityEvidence: '30 місць',
              participationEvidence: 'за заявкою',
              ageEvidence: '18+',
              priceEvidence: 'безкоштовно',
              itemsToBring: 'воду'
            })
          }
        })
      )
    );
    const result = await generateEventDraft('http://ollama.test', 'Книжковий клуб', categories);
    expect(result).toMatchObject({
      format: null,
      capacityLimit: null,
      participationMode: null,
      ageRestriction: null,
      isFree: null,
      priceText: null,
      itemsToBring: null
    });
  });

  it.each([
    { done: false, done_reason: 'stop' },
    { done: true, done_reason: 'length' }
  ])('rejects incomplete generation even with valid JSON: %j', async (completion) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ ...completion, message: { content: JSON.stringify(validFields) } })
        )
    );
    await expect(
      generateEventDraft('http://ollama.test', 'Meetup', categories)
    ).rejects.toMatchObject({ statusCode: 502 });
  });

  it('maps a connection lost while reading the response body to 503', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new TypeError('terminated'));
            }
          })
        )
      )
    );
    await expect(
      generateEventDraft('http://ollama.test', 'Meetup', categories)
    ).rejects.toMatchObject({ statusCode: 503 });
  });

  it('maps model transport failures and non-success responses to 503', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection refused')));
    await expect(
      generateEventDraft('http://ollama.test', 'Meetup', categories)
    ).rejects.toMatchObject({ statusCode: 503 });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    await expect(
      generateEventDraft('http://ollama.test', 'Meetup', categories)
    ).rejects.toMatchObject({ statusCode: 503 });
  });
});
