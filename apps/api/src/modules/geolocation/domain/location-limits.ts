export const MAX_OWNED_LOCATIONS = 500;

export const NEARBY_SEARCH_LIMITS = {
  defaultRadiusMeters: 5000,
  minRadiusMeters: 100,
  maxRadiusMeters: 100_000,
  defaultLimit: 50,
  maxLimit: 200
} as const;

export const BBOX_SEARCH_LIMITS = {
  maxBBoxSpanDegrees: 5,
  defaultLimit: 100,
  maxLimit: 500
} as const;
