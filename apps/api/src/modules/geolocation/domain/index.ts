export type { PrecisionLevel } from './types/precision-level.js';

export { isValidCoordinates, obfuscateCoordinates } from './utils/coordinates.js';

export type { Location, CatalogLocation, PublicLocationView } from './models/location.js';
export { toLocationProjection } from './models/location.js';

export type { GeocodingCache } from './models/geocoding-cache.js';
export type { GeoMarker } from './models/geo-marker.js';

export {
  InvalidCoordinatesError,
  LocationNotFoundError,
  GeocodingNotFoundError,
  GeocodingProviderError,
  BoundingBoxTooLargeError,
  LocationValidationError
} from './errors.js';
