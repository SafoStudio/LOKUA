import { NEARBY_SEARCH_LIMITS, BBOX_SEARCH_LIMITS } from './domain/location-limits.js';
import type { RequestHandler } from 'express';
import type { RequestRateLimitFactory } from '../../middlewares/request-rate-limit.js';
import type { DataSource } from 'typeorm';
import type { CityProvider, CountryProvider } from '../dictionaries/index.js';
import type { UserProvider } from '../users/index.js';
import type { TextModeration } from '../moderation/index.js';
import { env } from '../../config/env.js';
import { startBatchWorker } from '../../common/index.js';
import type { GeocodingProvider } from './application/ports/geocoding.provider.js';
import type { ReverseGeocodingProvider } from './application/ports/reverse-geocoding.provider.js';
import type { LocationProvider } from './application/ports/location.provider.js';
import { CreateLocationUseCase } from './application/use-cases/create-location.use-case.js';
import { FindPublicLocationByIdUseCase } from './application/use-cases/find-public-location-by-id.use-case.js';
import { SearchLocationsNearbyUseCase } from './application/use-cases/search-locations-nearby.use-case.js';
import { SearchLocationsInBBoxUseCase } from './application/use-cases/search-locations-in-bbox.use-case.js';
import { GeocodeAddressUseCase } from './application/use-cases/geocode-address.use-case.js';
import { ReverseGeocodeUseCase } from './application/use-cases/reverse-geocode.use-case.js';
import { LocationEntity } from './infrastructure/persistence/entities/location.entity.js';
import { GeocodingCacheEntity } from './infrastructure/persistence/entities/geocoding-cache.entity.js';
import { LocationRepositoryAdapter } from './infrastructure/persistence/adapters/location.repository.adapter.js';
import { LocationProviderAdapter } from './infrastructure/persistence/adapters/location.provider.adapter.js';
import { GeocodingCacheRepositoryAdapter } from './infrastructure/persistence/adapters/geocoding-cache.repository.adapter.js';
import { NominatimGeocodingProvider } from './infrastructure/providers/nominatim-geocoding.provider.js';
import { createGeolocationController } from './presentation/http/geolocation.controller.js';
import { createGeolocationRouter } from './presentation/http/geolocation.routes.js';
import { reserveGeocodingSlot } from './infrastructure/persistence/adapters/geocoding-request-slot.js';

const geocodingCacheTtlSeconds = 30 * 24 * 3600;
const cacheCleanupIntervalMs = 60 * 60_000;

export interface CreateGeolocationModuleDependencies {
  dataSource: DataSource;
  cities: CityProvider;
  countries: CountryProvider;
  users: UserProvider;
  requireAuth: RequestHandler;
  geocodingProvider?: GeocodingProvider;
  reverseGeocodingProvider?: ReverseGeocodingProvider;
  rateLimit?: RequestRateLimitFactory;
  textModeration?: TextModeration;
}

export function createGeolocationModule({
  dataSource,
  cities,
  countries,
  users,
  requireAuth,
  geocodingProvider,
  reverseGeocodingProvider,
  rateLimit,
  textModeration
}: CreateGeolocationModuleDependencies) {
  const locationRepository = new LocationRepositoryAdapter(
    dataSource.getRepository(LocationEntity)
  );

  const cacheRepository = new GeocodingCacheRepositoryAdapter(
    dataSource.getRepository(GeocodingCacheEntity)
  );

  const defaultNominatim = new NominatimGeocodingProvider({
    baseUrl: env.NOMINATIM_BASE_URL,
    acquireSlot: () => reserveGeocodingSlot(dataSource)
  });
  const geoProvider = geocodingProvider ?? defaultNominatim;
  const reverseGeoProvider = reverseGeocodingProvider ?? defaultNominatim;

  const createLocation = new CreateLocationUseCase(
    locationRepository,
    cities,
    countries,
    users,
    textModeration
  );

  const searchNearby = new SearchLocationsNearbyUseCase(locationRepository, NEARBY_SEARCH_LIMITS);

  const searchInBBox = new SearchLocationsInBBoxUseCase(locationRepository, BBOX_SEARCH_LIMITS);

  const geocodeAddress = new GeocodeAddressUseCase(geoProvider, cacheRepository, {
    cacheTtlSeconds: geocodingCacheTtlSeconds
  });

  const reverseGeocode = new ReverseGeocodeUseCase(reverseGeoProvider);

  const discoverableLocations = {
    findById: (id: string) => locationRepository.findDiscoverableById(id)
  };
  const controller = createGeolocationController({
    createLocation,
    findExactById: (id, viewerId) => locationRepository.findExactById(id, viewerId),
    findPublicLocationById: new FindPublicLocationByIdUseCase(discoverableLocations),
    searchNearby,
    searchInBBox,
    geocodeAddress,
    reverseGeocode
  });

  const router = createGeolocationRouter(controller, requireAuth, rateLimit);

  const locations: LocationProvider = new LocationProviderAdapter(
    locationRepository,
    createLocation
  );

  return {
    router,
    locations,
    startCacheCleanup: () =>
      startBatchWorker(
        async () => {
          await cacheRepository.deleteExpired();
          return false;
        },
        cacheCleanupIntervalMs,
        'Geocoding cache cleanup failed'
      )
  };
}

export type GeolocationModule = ReturnType<typeof createGeolocationModule>;
