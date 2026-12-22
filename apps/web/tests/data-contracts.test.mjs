import assert from 'node:assert/strict';
import test from 'node:test';
import {
  citiesSchema,
  feedSchema,
  memberEventSchema,
  publicEventSchema,
  publicFeedSchema
} from '../src/modules/events/api/event-schemas.ts';
import { memberSessionSchema } from '../src/modules/account/session-schema.ts';
import { readOptionalProfile } from '../src/modules/account/profile-fields.tsx';
import { city, event, eventDetail, feedPage, privateAddress, privateMeeting } from './fixtures/events.mjs';

test('public and member feeds validate dates, timezones, statuses and pagination', () => {
  assert.deepEqual(feedSchema.parse(feedPage()), feedPage());
  for (const invalid of [
    { ...event, firstStartsAt: 'tomorrow' },
    { ...event, timezone: 'Invalid/Timezone' },
    { ...event, status: 'DRAFT' },
    { ...event, ageRestriction: 'UNKNOWN' }
  ]) {
    assert.equal(feedSchema.safeParse(feedPage([invalid])).success, false);
  }
  assert.equal(feedSchema.safeParse({ data: [event], pagination: { hasMore: true, nextCursor: null } }).success, false);
  const adultEvent = { ...event, ageRestriction: 'EIGHTEEN_PLUS' };
  assert.equal(feedSchema.safeParse(feedPage([adultEvent])).success, true);
  assert.equal(publicFeedSchema.safeParse(feedPage([adultEvent])).success, false);
});

test('public event data strips authenticated fields and exact addresses', () => {
  const result = publicEventSchema.parse({ data: eventDetail }).data;
  assert.equal(result.location.address, null);
  assert.equal('onlineUrl' in result, false);
  assert.equal('actions' in result, false);
  assert.equal('participationStatus' in result, false);
  assert.equal('participantAvatars' in result, false);
  assert.equal(JSON.stringify(result).includes(privateAddress), false);
  assert.equal(JSON.stringify(result).includes(privateMeeting), false);
  assert.equal(publicEventSchema.safeParse({ data: { ...eventDetail, ageRestriction: 'SIXTEEN_PLUS' } }).success, false);
});

test('member event details retain allowed fields and distinguish drafts', () => {
  const parsed = memberEventSchema.parse({ data: eventDetail }).data;
  assert.equal(parsed.location.address, privateAddress);
  assert.equal(parsed.onlineUrl, privateMeeting);
  assert.equal(parsed.actions.canCancelParticipation, true);
  assert.deepEqual(memberEventSchema.parse({ data: { ...event, status: 'DRAFT' } }).data, {
    id: event.id, slug: event.slug, status: 'DRAFT'
  });
  assert.equal(memberEventSchema.safeParse({ data: { ...eventDetail, actions: undefined } }).success, false);
  assert.equal(memberEventSchema.safeParse({ data: { ...eventDetail, participationStatus: 'UNKNOWN' } }).success, false);
});

test('cancelled event details retain the reason for cancellation', () => {
  const cancelled = { ...eventDetail, status: 'CANCELLED', cancellationReason: 'Зміна планів' };
  assert.equal(publicEventSchema.parse({ data: cancelled }).data.cancellationReason, cancelled.cancellationReason);
  assert.equal(memberEventSchema.parse({ data: cancelled }).data.cancellationReason, cancelled.cancellationReason);
});

test('onboarding and profile editing serialize optional profile fields consistently', () => {
  const form = new FormData();
  form.set('bio', '  Люблю подорожі  ');
  form.set('languages', ' uk, en, , pl ');
  form.set('social-telegram', ' https://t.me/example ');
  form.set('social-instagram', '');
  assert.deepEqual(readOptionalProfile(form), {
    bio: 'Люблю подорожі',
    languages: ['uk', 'en', 'pl'],
    socialLinks: { telegram: 'https://t.me/example' }
  });
  assert.deepEqual(readOptionalProfile(new FormData()), { bio: null, languages: [], socialLinks: {} });
});

test('map city contract rejects invalid coordinates', () => {
  assert.deepEqual(citiesSchema.parse({ data: [city] }).data, [city]);
  assert.equal(citiesSchema.safeParse({ data: [{ ...city, latitude: 91 }] }).success, false);
  assert.equal(citiesSchema.safeParse({ data: [{ ...city, longitude: -181 }] }).success, false);
});

test('session contract validates the user role and account capabilities', () => {
  const user = {
    id: event.id,
    email: 'member@example.test',
    name: 'Member',
    emailVerified: true,
    onboardingCompleted: true,
    role: 'USER',
    canOrganize: true,
    canOrganizeAdult: false
  };
  assert.deepEqual(memberSessionSchema.parse({ user }), { user });
  assert.equal(memberSessionSchema.safeParse({ user: { ...user, role: 'OWNER' } }).success, false);
  assert.equal(memberSessionSchema.safeParse({ user: { ...user, canOrganize: 'yes' } }).success, false);
});
