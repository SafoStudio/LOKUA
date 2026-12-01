import { EVENT_LIMITS } from '../../domain/event-limits.js';
import { z } from 'zod';
import { eventText } from './event-text.schema.js';

const eventDate = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const optionalNullableUrl = z
  .string()
  .trim()
  .pipe(z.union([z.url(), z.literal('')]))
  .nullable()
  .optional();

export const createEventSchema = z
  .object({
    title: eventText(EVENT_LIMITS.titleMinLength, EVENT_LIMITS.titleMaxLength),
    categoryId: z.uuid(),
    tags: z
      .array(eventText(1, EVENT_LIMITS.tagMaxLength).transform((value) => value.toLowerCase()))
      .max(EVENT_LIMITS.tags)
      .optional(),
    description: eventText(1, EVENT_LIMITS.descriptionMaxLength),

    coverUrl: optionalNullableUrl,
    mediaUrls: z.array(z.url()).max(EVENT_LIMITS.additionalPhotos).optional(),

    format: z.enum(['OFFLINE', 'ONLINE']),
    primaryLocationId: z.uuid().nullable().optional(),
    onlineUrl: optionalNullableUrl,
    hideExactAddress: z.boolean().optional(),

    capacityLimit: z.number().int().min(1).max(2_147_483_647).nullable().optional(),
    participationMode: z.enum(['FREE', 'REQUEST']),
    ageRestriction: z.enum(['ALL', 'SIXTEEN_PLUS', 'EIGHTEEN_PLUS']),

    isFree: z.boolean(),
    priceText: eventText(1, EVENT_LIMITS.priceMaxLength).nullable().optional(),
    itemsToBring: eventText(0, EVENT_LIMITS.itemsMaxLength).nullable().optional(),

    firstStartsAt: eventDate.nullable().optional(),
    firstEndsAt: eventDate.nullable().optional(),
    timezone: eventText(1, 64).optional()
  })
  .strict();

export type CreateEventSchema = z.infer<typeof createEventSchema>;
