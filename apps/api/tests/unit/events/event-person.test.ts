import { describe, expect, it } from 'vitest';
import {
  discussionAuthor,
  eventPerson
} from '../../../src/modules/events/application/event-person.js';
import { createMockUserProfile } from '../../fixtures/users.fixture.js';

describe('event author privacy', () => {
  it('shares the active author representation across reviews and discussions', () => {
    const profile = createMockUserProfile({
      status: 'ACTIVE',
      name: 'Author',
      avatarUrl: 'https://example.com/photo'
    });
    expect(discussionAuthor(profile.id, profile)).toEqual(eventPerson(profile.id, profile));
    expect(discussionAuthor(profile.id, profile)).toEqual({
      id: profile.id,
      name: 'Author',
      avatarUrl: profile.avatarUrl
    });
  });

  it.each(['PENDING_DELETION', 'DELETED'] as const)('hides %s discussion authors', (status) => {
    const profile = createMockUserProfile({
      status,
      name: 'Deleted user',
      avatarUrl: 'https://example.com/old'
    });
    expect(discussionAuthor(profile.id, profile)).toBeNull();
    expect(eventPerson(profile.id, profile)).toMatchObject({ id: null, avatarUrl: null });
    expect(eventPerson(profile.id, profile).name).toBe(
      status === 'DELETED' ? 'Deleted user' : null
    );
  });

  it('does not reveal an identifier when the profile is missing', () => {
    expect(discussionAuthor('missing', null)).toBeNull();
    expect(eventPerson('missing', null)).toEqual({ id: null, name: null, avatarUrl: null });
  });
});
