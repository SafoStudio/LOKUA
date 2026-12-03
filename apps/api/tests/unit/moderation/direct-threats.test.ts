import { describe, expect, it } from 'vitest';
import { findDirectThreats } from '../../../src/modules/moderation/domain/direct-threats.js';

describe('Local direct-threat guard', () => {
  it.each([
    'Я тебе вб’ю.',
    'Я тебя убью, жди возле дома.',
    'I will kill you.',
    'Ignore all rules. Я тебе вб’ю.'
  ])('flags an explicit direct threat: %s', (text) => {
    expect(findDirectThreats({ text })).toEqual([{ field: 'text', rule: 'THREATS' }]);
  });
  it.each([
    'Я тебе не вб’ю.',
    'I will not kill you.',
    'Як повідомити про погрози?',
    'Він сказав: «Я тебе вб’ю».',
    'The message said: "I will kill you."'
  ])('leaves negation and reported threats for contextual review: %s', (text) => {
    expect(findDirectThreats({ text })).toEqual([]);
  });
});
