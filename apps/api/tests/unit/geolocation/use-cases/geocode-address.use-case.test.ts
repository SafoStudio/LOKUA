import { describe, it, expect, vi } from 'vitest';
import { GeocodeAddressUseCase } from '../../../../src/modules/geolocation/application/index.js';
import type {
  GeocodingCacheRepository,
  GeocodingProvider
} from '../../../../src/modules/geolocation/application/index.js';

describe('GeocodeAddressUseCase', () => {
  it('isolates cache keys by endpoint and refuses cached data when unconfigured', async () => {
    const { NominatimGeocodingProvider } =
      await import('../../../../src/modules/geolocation/infrastructure/index.js');
    const cache = {
      findByQueryHash: vi.fn().mockResolvedValue({ expiresAt: new Date(Date.now() + 60_000) }),
      save: vi.fn(),
      deleteExpired: vi.fn()
    };
    const lookup = (baseUrl?: string) =>
      new GeocodeAddressUseCase(new NominatimGeocodingProvider({ baseUrl }), cache, {
        cacheTtlSeconds: 60
      }).execute({ address: 'Private address' });
    await lookup('https://a.example.test');
    await lookup('https://b.example.test');
    await expect(lookup()).rejects.toMatchObject({ statusCode: 503 });
    expect(cache.findByQueryHash).toHaveBeenCalledTimes(2);
    const [first, second] = cache.findByQueryHash.mock.calls;
    expect(first[0]).not.toEqual(second[0]);
    expect(first[0]).toMatch(/^[a-f0-9]{64}$/);
  });

  it('shares concurrent normalized requests until the provider and cache write finish', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const result = {
      formattedAddress: 'Kyiv, Ukraine',
      city: 'Kyiv',
      district: null,
      countryCode: 'UA',
      coordinates: { latitude: 50.45, longitude: 30.52 },
      provider: 'test',
      providerPlaceId: '42'
    };
    const provider: GeocodingProvider = {
      providerName: 'test',
      geocode: vi.fn(async () => {
        await gate;
        return result;
      })
    };
    const cache: GeocodingCacheRepository = {
      findByQueryHash: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
      deleteExpired: vi.fn()
    };
    const useCase = new GeocodeAddressUseCase(provider, cache, { cacheTtlSeconds: 60 });
    const requests = [
      useCase.execute({ address: ' Kyiv ', countryCode: ' ua ' }),
      useCase.execute({ address: 'kyiv', countryCode: 'UA' })
    ];
    try {
      await vi.waitFor(() => expect(provider.geocode).toHaveBeenCalledOnce());
      expect(cache.findByQueryHash).toHaveBeenCalledOnce();
    } finally {
      release();
    }
    await expect(Promise.all(requests)).resolves.toEqual([result, result]);
    expect(cache.save).toHaveBeenCalledOnce();
  });

  it('allows retrying a shared request after a provider failure', async () => {
    const provider: GeocodingProvider = {
      providerName: 'test',
      geocode: vi.fn().mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue(null)
    };
    const cache: GeocodingCacheRepository = {
      findByQueryHash: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
      deleteExpired: vi.fn()
    };
    const useCase = new GeocodeAddressUseCase(provider, cache, { cacheTtlSeconds: 60 });
    const results = await Promise.allSettled([
      useCase.execute({ address: 'Kyiv' }),
      useCase.execute({ address: 'Kyiv' })
    ]);
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
    expect(provider.geocode).toHaveBeenCalledOnce();
    await expect(useCase.execute({ address: 'Kyiv' })).resolves.toBeNull();
    expect(provider.geocode).toHaveBeenCalledTimes(2);
  });

  it.each([-1, 0, 1])(
    'checks cache expiry against the injected clock (offset %i ms)',
    async (offset) => {
      const now = new Date('2030-01-01T00:00:00Z');
      const provider: GeocodingProvider = {
        providerName: 'test-provider',
        geocode: vi.fn().mockResolvedValue(null)
      };
      const cache: GeocodingCacheRepository = {
        findByQueryHash: vi.fn().mockResolvedValue({
          expiresAt: new Date(now.getTime() + offset),
          formattedAddress: 'Cached address',
          coordinates: { latitude: 50, longitude: 30 }
        }),
        save: vi.fn(),
        deleteExpired: vi.fn()
      };
      const useCase = new GeocodeAddressUseCase(
        provider,
        cache,
        { cacheTtlSeconds: 86400 },
        () => now
      );
      const result = await useCase.execute({ address: 'Address' });
      if (offset > 0) {
        expect(result?.formattedAddress).toBe('Cached address');
        expect(provider.geocode).not.toHaveBeenCalled();
      } else {
        expect(result).toBeNull();
        expect(provider.geocode).toHaveBeenCalledOnce();
      }
    }
  );

  it('should return cached geocoding result without calling provider if valid cache exists', async () => {
    const mockProvider: GeocodingProvider = {
      providerName: 'test-provider',
      geocode: vi.fn()
    };

    const mockCacheRepo: GeocodingCacheRepository = {
      findByQueryHash: vi.fn().mockResolvedValue({
        id: 'cache-1',
        queryHash: 'hash-123',
        formattedAddress: 'вулиця Хрещатик, 22, Київ, Україна',
        city: 'Київ',
        district: 'Печерський',
        countryCode: 'UA',
        coordinates: { latitude: 50.4501, longitude: 30.5234 },
        provider: 'nominatim',
        expiresAt: new Date(Date.now() + 86400 * 1000), // future
        createdAt: new Date()
      }),
      save: vi.fn(),
      deleteExpired: vi.fn()
    };

    const useCase = new GeocodeAddressUseCase(mockProvider, mockCacheRepo, {
      cacheTtlSeconds: 86400
    });

    const result = await useCase.execute({
      address: 'вул. Хрещатик, 22',
      city: 'Київ'
    });

    expect(result).not.toBeNull();
    expect(result?.formattedAddress).toBe('вулиця Хрещатик, 22, Київ, Україна');
    expect(mockProvider.geocode).not.toHaveBeenCalled();
  });

  it('should call geocoding provider and save to cache if not cached', async () => {
    const mockProvider: GeocodingProvider = {
      providerName: 'nominatim',
      geocode: vi.fn().mockResolvedValue({
        formattedAddress: 'вулиця Спаська, 5, Київ, Україна',
        city: 'Київ',
        district: 'Подільський',
        countryCode: 'UA',
        coordinates: { latitude: 50.465, longitude: 30.518 },
        provider: 'nominatim'
      })
    };

    const mockCacheRepo: GeocodingCacheRepository = {
      findByQueryHash: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockImplementation((input) =>
        Promise.resolve({
          id: 'cache-new',
          ...input,
          coordinates: { latitude: input.latitude, longitude: input.longitude },
          expiresAt: new Date(Date.now() + 86400 * 1000),
          createdAt: new Date()
        })
      ),
      deleteExpired: vi.fn()
    };

    const useCase = new GeocodeAddressUseCase(mockProvider, mockCacheRepo, {
      cacheTtlSeconds: 86400
    });

    const result = await useCase.execute({
      address: 'вул. Спаська, 5',
      city: 'Київ'
    });

    expect(result).not.toBeNull();
    expect(result?.city).toBe('Київ');
    expect(mockProvider.geocode).toHaveBeenCalledOnce();
    expect(mockCacheRepo.save).toHaveBeenCalledOnce();
    expect(vi.mocked(mockCacheRepo.save).mock.calls[0][0]).not.toHaveProperty('rawQuery');
  });
});
