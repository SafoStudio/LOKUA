import { describe, expect, it } from 'vitest';
import {
  ageFrom,
  capacityFrom,
  formatFrom,
  groundedProse,
  itemsFrom,
  locationFrom,
  participationFrom,
  priceFrom,
  sourcePhrase,
  timeFrom
} from '../../../src/modules/assistant/event-draft-evidence.js';

describe('Source evidence normalization', () => {
  it('requires a quoted source and rejects a quote stripped of negation', () => {
    expect(sourcePhrase('18+', 'Для всіх')).toBeNull();
    expect(sourcePhrase('Онлайн', 'онлайн-лекція')).toBe('Онлайн');
    expect(sourcePhrase('безкоштовно', 'Подія не безкоштовно')).toBeNull();
  });

  it('keeps price independent of registration and rejects contradictory prices', () => {
    expect(priceFrom('вільний запис')).toBeNull();
    expect(priceFrom('free registration')).toBeNull();
    expect(priceFrom('безкоштовна реєстрація')).toBeNull();
    expect(priceFrom('безоплатна участь')).toBe(true);
    expect(priceFrom('безкоштовно')).toBe(true);
    expect(priceFrom('200 грн')).toBe(false);
    expect(priceFrom('0 грн')).toBe(true);
    expect(priceFrom('1 000 грн')).toBe(false);
    expect(priceFrom('0 грн або 200 грн')).toBeNull();
    expect(priceFrom('18:00')).toBeNull();
    expect(priceFrom('безкоштовно або 200 грн')).toBeNull();
    expect(priceFrom('не безкоштовно')).toBeNull();
    expect(participationFrom('за заявкою')).toBe('REQUEST');
    expect(participationFrom('вільний запис')).toBe('FREE');
    expect(participationFrom('за заявкою або вільний запис')).toBeNull();
  });

  it('requires explicit format and age facts rather than activity defaults', () => {
    expect(formatFrom('Пробіжка у Львові')).toBeNull();
    expect(formatFrom('Онлайн')).toBe('ONLINE');
    expect(formatFrom('наживо')).toBe('OFFLINE');
    expect(formatFrom('не онлайн')).toBeNull();
    expect(formatFrom('заочно')).toBeNull();
    expect(ageFrom(null)).toBeNull();
    expect(ageFrom('18+')).toBe('EIGHTEEN_PLUS');
    expect(ageFrom('16+')).toBe('SIXTEEN_PLUS');
    expect(ageFrom('для всіх вікових груп')).toBe('ALL');
    expect(ageFrom('16+ або 18+')).toBeNull();
  });

  it('distinguishes capacity, price, age, time and location', () => {
    expect(capacityFrom('20 місць')).toBe(20);
    expect(capacityFrom('18+')).toBeNull();
    expect(capacityFrom('200 грн')).toBeNull();
    expect(capacityFrom('18:00')).toBeNull();
    expect(capacityFrom('0 місць')).toBeNull();
    expect(capacityFrom('-10 місць')).toBeNull();
    expect(capacityFrom('1.5 seats')).toBeNull();
    expect(capacityFrom('2147483648 місць')).toBeNull();
    expect(capacityFrom('10 місць або 20 місць')).toBeNull();
    expect(capacityFrom('12 або 20 місць')).toBeNull();
    expect(locationFrom('у суботу о 18:00')).toBeNull();
    expect(locationFrom('вул. Середня, 5')).toBe('вул. Середня, 5');
    expect(locationFrom('у Львові')).toBe('у Львові');
    expect(locationFrom('Шаховий клуб', 'Шаховий клуб')).toBeNull();
    expect(locationFrom('місце поки невідоме')).toBeNull();
    expect(locationFrom('Футбол у неділю')).toBeNull();
    expect(timeFrom('пробіжка')).toBeNull();
    expect(timeFrom('завтра о 7:00')).toBe('завтра о 7:00');
    expect(itemsFrom('наживо', 'Тренування наживо')).toBeNull();
    expect(itemsFrom('воду', 'Принести воду')).toBe('воду');
  });

  it('falls back to the original text when generated prose adds a price or an age rule', () => {
    expect(
      groundedProse('Безкоштовна онлайн-лекція', 'Online lecture, free registration', 1, 1000)
    ).toBe('Online lecture, free registration');
    expect(groundedProse('Для всіх вікових груп', 'Лекція 18+', 1, 1000)).toBe('Лекція 18+');
    expect(groundedProse('Книжковий клуб', 'Книжковий клуб у Львові', 5, 100)).toBe(
      'Книжковий клуб'
    );
  });
});
