export const city = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'SSR Test City',
  slug: 'kyiv',
  latitude: 50.45,
  longitude: 30.52,
  bbox: null
};

export const category = { id: '22222222-2222-4222-8222-222222222222', name: 'SSR Test Category' };

export const event = {
  id: '33333333-3333-4333-8333-333333333333',
  slug: 'ssr-public-event',
  title: 'SSR public event',
  description: 'Public event description for server rendering.',
  coverUrl: null,
  tags: ['music'],
  status: 'PUBLISHED',
  ageRestriction: 'ALL',
  participationMode: 'FREE',
  timezone: 'Europe/Kyiv',
  format: 'OFFLINE',
  firstStartsAt: '2030-07-10T14:00:00.000Z'
};

export const secondEvent = {
  ...event,
  id: '44444444-4444-4444-8444-444444444444',
  slug: 'ssr-second-event',
  title: 'SSR second event',
  status: 'FULL'
};

export const privateAddress = 'PRIVATE SSR STREET ADDRESS';
export const privateMeeting = 'https://private.example.test/only-for-participants';

export const eventDetail = {
  ...event,
  rating: null,
  ratingCount: 0,
  capacityLimit: 20,
  itemsToBring: null,
  mediaUrls: [],
  categoryId: category.id,
  location: { cityId: city.id, districtName: 'SSR district', address: privateAddress },
  firstEndsAt: '2030-07-10T16:00:00.000Z',
  cancellationReason: null,
  organizer: { id: null, name: 'SSR Organizer', rating: null, ratingCount: 0 },
  organizerReviews: { data: [] },
  approvedParticipantCount: 2,
  isFree: true,
  priceText: null,
  onlineUrl: privateMeeting,
  participationStatus: 'APPROVED',
  participantAvatars: [],
  actions: { canJoin: false, canApply: false, canCancelParticipation: true, canReview: false }
};

export function feedPage(data = [event], nextCursor = null) {
  return { data, pagination: { hasMore: nextCursor !== null, nextCursor } };
}
