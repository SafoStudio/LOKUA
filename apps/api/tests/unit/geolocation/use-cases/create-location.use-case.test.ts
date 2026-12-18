import { createMockAuthUser } from '../../../fixtures/users.fixture.js';
import { describe, it, expect, vi } from 'vitest';
import { CreateLocationUseCase } from '../../../../src/modules/geolocation/application/index.js';
import type { LocationRepository } from '../../../../src/modules/geolocation/application/index.js';
import type { CityProvider, CountryProvider } from '../../../../src/modules/dictionaries/index.js';
import type { AuthUserProvider } from '../../../../src/modules/users/index.js';
import { InvalidCoordinatesError } from '../../../../src/modules/geolocation/index.js';

describe('CreateLocationUseCase', () => {
  const mockLocationRepo: LocationRepository = {
    findById: vi.fn(),
    countOwned: vi.fn(),
    districtBelongsToCity: vi.fn(),
    create: vi.fn().mockImplementation((input) =>
      Promise.resolve({
        id: 'mock-loc-uuid',
        ...input,
        createdAt: new Date(),
        updatedAt: new Date()
      })
    ),
    findNearby: vi.fn(),
    findInBBox: vi.fn(),
    search: vi.fn()
  };

  const mockCityProvider = {
    findById: vi.fn().mockResolvedValue({ id: 'city-kyiv', isActive: true, countryCode: 'UA' })
  } as unknown as CityProvider;

  const mockCountryProvider = {
    findByCode: vi.fn().mockResolvedValue({ code: 'UA' })
  } as unknown as CountryProvider;

  const mockAuthUserProvider = {
    findById: vi.fn().mockResolvedValue(null)
  } as unknown as AuthUserProvider;

  const useCase = new CreateLocationUseCase(
    mockLocationRepo,
    mockCityProvider,
    mockCountryProvider,
    mockAuthUserProvider,
    { assertAllowed: vi.fn() },
    { run: vi.fn() }
  );

  it.each(['blocked', 'revoked', 'quota', 'active'])(
    'locks the current owner before saving (%s)',
    async (scenario) => {
      const session = createMockAuthUser();
      const tx = {} as never;
      const findById = vi.fn().mockResolvedValue({
        ...session,
        status: scenario === 'blocked' ? 'BLOCKED_PERMANENT' : 'ACTIVE',
        sessionVersion: scenario === 'revoked' ? 'changed' : undefined
      });
      const create = vi.fn();
      const countOwned = vi.fn().mockResolvedValue(scenario === 'quota' ? 500 : 0);
      const place = new CreateLocationUseCase(
        { ...mockLocationRepo, create, countOwned },
        {
          findById: vi.fn().mockResolvedValue({
            isActive: true,
            countryCode: 'UA',
            latitude: 50,
            longitude: 30
          })
        } as never,
        mockCountryProvider,
        { findById } as never,
        { assertAllowed: vi.fn() },
        { run: (fn) => fn(tx) }
      );
      const point = { latitude: 50.123, longitude: 30.123 };
      const input = {
        name: 'Place',
        address: 'Address',
        cityId: 'city',
        districtId: null,
        exactCoordinates: point,
        publicCoordinates: point,
        createdBy: 'forged'
      };
      const result = place.execute(input, session);
      if (scenario === 'active') {
        await result;
        expect(create).toHaveBeenCalledWith(
          expect.objectContaining({
            createdBy: session.id,
            publicCoordinates: { latitude: 50, longitude: 30 }
          }),
          tx
        );
      } else {
        await expect(result).rejects.toMatchObject({ statusCode: 400 });
        expect(create).not.toHaveBeenCalled();
      }
      expect(findById).toHaveBeenCalledWith(session.id, tx, true);
    }
  );

  it('should create location and generate public coordinates if not provided', async () => {
    const result = await useCase.createCatalog({
      name: 'Coffee Point',
      address: 'вул. Хрещатик, 1',
      cityId: 'city-kyiv',
      districtId: null,
      exactCoordinates: { latitude: 50.450123, longitude: 30.523456 }
    });

    expect(result.id).toBe('mock-loc-uuid');
    expect(result.name).toBe('Coffee Point');
    expect(result.publicCoordinates).toEqual({
      latitude: 50.45,
      longitude: 30.52
    });

    expect(mockCityProvider.findById).toHaveBeenCalledWith('city-kyiv');
    expect(mockCountryProvider.findByCode).toHaveBeenCalledWith('UA');
    expect(mockLocationRepo.create).toHaveBeenCalledOnce();
  });

  it('should throw InvalidCoordinatesError if latitude is invalid', async () => {
    await expect(
      useCase.createCatalog({
        name: 'Invalid Point',
        address: 'Nowhere',
        cityId: 'city-kyiv',
        districtId: null,
        exactCoordinates: { latitude: 100, longitude: 30 }
      })
    ).rejects.toThrow(InvalidCoordinatesError);

    expect(mockLocationRepo.create).not.toHaveBeenCalled();
  });
});
