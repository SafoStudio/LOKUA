import { z } from 'zod';
export const ratingSchema = z.object({ rating: z.number().nullable(), ratingCount: z.number() });
export const reviewSchema = z.object({
  id: z.uuid(),
  eventId: z.uuid(),
  eventTitle: z.string().optional(),
  eventSlug: z.string().optional(),
  author: z.object({ id: z.uuid().nullable(), name: z.string().nullable() }),
  rating: z.number(),
  text: z.string().nullable(),
  organizerReply: z.string().nullable(),
  isPinned: z.boolean()
});
export type Review = z.infer<typeof reviewSchema>;
export type Rating = z.infer<typeof ratingSchema>;
export function ratingLabel(value: Rating) {
  return value.rating === null
    ? 'Новий організатор'
    : '★ ' + value.rating.toLocaleString('uk-UA', { maximumFractionDigits: 1 }) + ' / 5';
}
