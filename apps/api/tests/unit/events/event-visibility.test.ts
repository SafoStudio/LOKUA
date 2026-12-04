import { describe, expect, it } from 'vitest';
import { AccessService } from '../../../src/modules/users/index.js';
import { canViewEventContent } from '../../../src/modules/events/application/event-visibility.js';
import { createMockAuthUser } from '../../fixtures/users.fixture.js';

const access = new AccessService();
const now = new Date('2026-11-25T12:00:00Z');
const adult = createMockAuthUser({ birthDate: new Date('2000-01-01') });
const minor = createMockAuthUser({ birthDate: new Date('2011-01-01') });
const owner = { ...minor, id: 'owner' };
const admin = { ...adult, role: 'ADMIN' as const };
const event = {
  organizerId: 'owner',
  isHiddenByAdmin: false,
  ageRestriction: 'EIGHTEEN_PLUS' as const
};

describe('shared event content visibility', () => {
  it.each([
    ['guest', null, false, false],
    ['adult', adult, false, true],
    ['minor', minor, false, false],
    ['owner', owner, false, true],
    ['administrator', admin, false, true],
    ['hidden from adult', adult, true, false],
    ['hidden from owner', owner, true, false],
    ['hidden from administrator', admin, true, true],
    ['inactive administrator', { ...admin, status: 'BLOCKED_PERMANENT' as const }, true, false]
  ])('%s', (_name, user, isHiddenByAdmin, expected) => {
    expect(
      canViewEventContent(
        { ...event, isHiddenByAdmin },
        {
          user,
          access,
          blockerIds: [],
          now
        }
      )
    ).toBe(expected);
  });

  it('excludes organizer blockers for regular viewers but preserves owner and administrator access', () => {
    const view = (user: typeof adult) =>
      canViewEventContent(event, {
        user,
        access,
        blockerIds: ['owner'],
        now
      });
    expect(view(adult)).toBe(false);
    expect(view(owner)).toBe(true);
    expect(view(admin)).toBe(true);
  });

  it('keeps unrestricted content available to guests', () => {
    expect(
      canViewEventContent(
        { ...event, ageRestriction: 'ALL' },
        {
          user: null,
          access,
          blockerIds: [],
          now
        }
      )
    ).toBe(true);
  });
});
