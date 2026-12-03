import 'dotenv/config';
import { describe, expect, it } from 'vitest';
import { generateEventDraft } from '../../../src/modules/assistant/ollama-event-draft.js';
import { ageFrom, priceFrom } from '../../../src/modules/assistant/event-draft-evidence.js';

const categories = [
  { slug: 'books', name: 'Книги' },
  { slug: 'sport', name: 'Спорт' },
  { slug: 'education', name: 'Освіта' }
];

const baseUrl = process.env.ASSISTANT_LIVE_TEST_URL;

describe.skipIf(!baseUrl)('Real Ollama extraction quality (opt-in)', () => {
  const cases = [
    {
      text: 'Пробіжка завтра о 17:00, вільний запис',
      expected: {
        categorySlug: 'sport',
        isFree: null,
        participationMode: 'FREE',
        format: null,
        where: null
      }
    },
    {
      text: 'Онлайн-лекція з історії для дорослих 18+, 200 грн, 20 місць, за заявкою, у суботу о 18:00',
      expected: {
        format: 'ONLINE',
        categorySlug: 'education',
        isFree: false,
        participationMode: 'REQUEST',
        capacityLimit: 20,
        ageRestriction: 'EIGHTEEN_PLUS',
        where: null
      }
    },
    {
      text: 'Книжковий клуб у Львові, безкоштовно, за заявкою',
      expected: {
        categorySlug: 'books',
        isFree: true,
        participationMode: 'REQUEST',
        format: null,
        when: null
      }
    },
    {
      text: 'Шаховий клуб',
      expected: {
        format: null,
        isFree: null,
        ageRestriction: null,
        capacityLimit: null,
        when: null,
        where: null
      }
    },
    {
      text: 'Книжковий клуб наживо у кафе на вул. Середня, 5, 16+, 8 місць, безкоштовно, вільний запис',
      expected: {
        categorySlug: 'books',
        format: 'OFFLINE',
        ageRestriction: 'SIXTEEN_PLUS',
        capacityLimit: 8,
        isFree: true,
        participationMode: 'FREE'
      }
    },
    {
      text: 'Онлайн-вебинар по истории, 18+, 300 грн, 15 мест, по заявке, завтра в 19:00',
      expected: {
        categorySlug: 'education',
        format: 'ONLINE',
        ageRestriction: 'EIGHTEEN_PLUS',
        capacityLimit: 15,
        isFree: false,
        participationMode: 'REQUEST',
        where: null
      }
    },
    {
      text: 'Online history lecture, all ages, free registration, 10 seats, tomorrow at 18:00',
      expected: {
        categorySlug: 'education',
        format: 'ONLINE',
        ageRestriction: 'ALL',
        capacityLimit: 10,
        isFree: null,
        participationMode: 'FREE',
        where: null
      }
    }
  ];
  it.each(cases)(
    '$text',
    async ({ text, expected }) => {
      const start = Date.now();
      const result = await generateEventDraft(baseUrl!, text, categories);
      console.log(JSON.stringify({ text, ms: Date.now() - start, result }));
      expect(result).toMatchObject(expected);
      for (const prose of [result.title, result.description]) {
        const price = priceFrom(prose);
        const age = ageFrom(prose);
        if (price !== null) expect(price).toBe(priceFrom(text));
        if (age !== null) expect(age).toBe(ageFrom(text));
      }
    },
    65_000
  );
});
