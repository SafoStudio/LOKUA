import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateEventDraft } from '../../../src/modules/assistant/ollama-event-draft.js';

const validFields = {
  title: 'Книжковий клуб',
  description: 'Зустріч для читачів.',
  categorySlug: 'books',
  format: null,
  capacityLimit: null,
  participationMode: 'FREE',
  ageRestriction: 'EIGHTEEN_PLUS',
  isFree: true,
  priceText: 'Безкоштовно',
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
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ message: { content: JSON.stringify(validFields) } }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await generateEventDraft(
      'http://ollama.test',
      'Книжковий клуб у Києві, зустріч в суботу',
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
  });

  it('drops date and location hints that are not quoted from the input', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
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
      vi.fn().mockResolvedValue(Response.json({ message: { content: '{invalid json' } }))
    );

    await expect(
      generateEventDraft('http://ollama.test', 'Meetup', categories)
    ).rejects.toMatchObject({ statusCode: 502 });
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
