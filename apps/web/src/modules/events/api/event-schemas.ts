import { z } from 'zod';
import { eventReferencePattern } from './event-link';
import { ratingSchema, reviewSchema } from './review';

const slug = z.string().max(160).regex(eventReferencePattern);
const dateTime = z.iso.datetime({ offset: true });
const timezone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat('uk-UA', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Invalid event timezone');

const eventSummary = z.object({
  id: z.uuid(),
  slug,
  title: z.string(),
  description: z.string(),
  coverUrl: z.string().nullable(),
  tags: z.array(z.string()).default([]),
  status: z.enum(['PUBLISHED', 'FULL', 'COMPLETED', 'CANCELLED']),
  ageRestriction: z.enum(['ALL', 'SIXTEEN_PLUS', 'EIGHTEEN_PLUS']),
  participationMode: z.enum(['FREE', 'REQUEST']),
  timezone,
  format: z.enum(['ONLINE', 'OFFLINE']),
  firstStartsAt: dateTime.nullable()
});

const pagination = z.object({
  hasMore: z.boolean(),
  nextCursor: z.string().min(1).max(512).nullable()
}).refine((page) => page.hasMore === (page.nextCursor !== null), 'Inconsistent pagination');

const feedEvent = eventSummary.extend({ status: z.enum(['PUBLISHED', 'FULL']) });
export const feedSchema = z.object({
  data: z.array(feedEvent),
  pagination
});
export const publicFeedSchema = feedSchema.extend({
  data: z.array(feedEvent.extend({ ageRestriction: z.literal('ALL') }))
});

const city = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  bbox: z.object({ coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))) }).nullable()
});

export const citiesSchema = z.object({ data: z.array(city) });
export const choicesSchema = z.object({ data: z.array(z.object({ id: z.uuid(), name: z.string() })) });

export const eventDetailSchema = eventSummary.extend({
  ...ratingSchema.shape,
  capacityLimit: z.number().int().nonnegative().nullable(),
  itemsToBring: z.string().nullable(),
  mediaUrls: z.array(z.string()),
  categoryId: z.uuid(),
  location: z.object({
    districtName: z.string().nullable(),
    cityId: z.uuid(),
    address: z.string().nullable()
  }).nullable(),
  firstEndsAt: dateTime.nullable(),
  organizer: ratingSchema.extend({ id: z.uuid().nullable(), name: z.string().nullable() }),
  organizerReviews: z.object({ data: z.array(reviewSchema) }),
  approvedParticipantCount: z.number().int().nonnegative(),
  isFree: z.boolean(),
  priceText: z.string().nullable(),
  cancellationReason: z.string().nullable()
});

// Anonymous server renders never serialize member-only details, even if a response contains them.
export const publicEventSchema = z.object({
  data: eventDetailSchema.extend({
    ageRestriction: z.literal('ALL'),
    location: eventDetailSchema.shape.location.transform((location) =>
      location ? { ...location, address: null } : null
    )
  })
});

const memberEvent = eventDetailSchema.extend({
  participationStatus: z.enum([
    'PENDING', 'APPROVED', 'REJECTED', 'NOT_CONSIDERED', 'CANCELLED_BY_USER', 'REMOVED_BY_ORGANIZER'
  ]).nullable(),
  onlineUrl: z.string().nullable(),
  participantAvatars: z.array(z.object({ id: z.uuid(), avatarUrl: z.string().nullable() })),
  actions: z.object({
    canJoin: z.boolean(),
    canApply: z.boolean(),
    canCancelParticipation: z.boolean(),
    canReview: z.boolean()
  })
});

const draftEvent = z.object({ id: z.uuid(), slug, status: z.literal('DRAFT') });
export const memberEventSchema = z.object({ data: z.union([draftEvent, memberEvent]) });

export type EventSummary = z.infer<typeof eventSummary>;
export type EventDetail = z.infer<typeof eventDetailSchema>;
export type FeedPage = z.infer<typeof feedSchema>;
export type MapCity = z.infer<typeof city>;
export type EventLabels = {
  category?: { id: string; name: string };
  city?: { id: string; name: string };
};
