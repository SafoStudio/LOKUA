export const EVENT_LIMITS = {
  upcomingPerOrganizer: 10,
  titleMinLength: 5,
  titleMaxLength: 100,
  descriptionMaxLength: 3000,
  tags: 10,
  tagMaxLength: 30,
  additionalPhotos: 5,
  priceMaxLength: 100,
  itemsMaxLength: 500,
  reasonMaxLength: 300,
  participationTextMaxLength: 300,
  commentMaxLength: 1000,
  reviewMaxLength: 1000,
  pinnedReviews: 3,
  commentsPerWindow: 20,
  mapSpanDegrees: 5
} as const;

export const EVENT_TIMING = {
  publicationLeadMs: 60 * 60 * 1000,
  publicationHorizonMonths: 6,
  reviewWindowMs: 7 * 24 * 60 * 60 * 1000,
  commentWindowMs: 60 * 60 * 1000
} as const;
