import { MAX_OWNED_LOCATIONS } from '../../domain/location-limits.js';
import type { LocationRepository } from '../index.js';
import type { Location } from '../../index.js';
import type { CityProvider, CountryProvider } from '../../../dictionaries/index.js';
import type { UnitOfWork } from '../../../../common/index.js';
import { findCurrentAccountForUpdate } from '../../../users/index.js';
import type { AuthUser, AuthUserProvider } from '../../../users/index.js';
import {
  isValidCoordinates,
  obfuscateCoordinates,
  InvalidCoordinatesError,
  LocationValidationError
} from '../../domain/index.js';

import type { TextModeration } from '../../../moderation/index.js';

export interface CreateLocationUseCaseInput {
  name: string;
  address: string;
  cityId: string;
  districtId: string | null;
  countryCode?: string;
  exactCoordinates: { latitude: number; longitude: number };
  provider?: string;
  providerPlaceId?: string | null;
}

export class CreateLocationUseCase {
  constructor(
    private readonly locationRepository: LocationRepository,
    private readonly cityProvider: CityProvider,
    private readonly countryProvider: CountryProvider,
    private readonly users: AuthUserProvider,
    private readonly textModeration: TextModeration,
    private readonly unitOfWork: UnitOfWork
  ) {}

  async execute(input: CreateLocationUseCaseInput, session: AuthUser): Promise<Location> {
    const { city, data } = await this.validate(input);
    await this.textModeration.assertAllowed(session.id, { name: data.name, address: data.address });
    return this.unitOfWork.run(async (tx) => {
      const owner = await findCurrentAccountForUpdate(this.users, session, tx);
      if (!owner) throw new LocationValidationError('Location owner is unavailable');
      if ((await this.locationRepository.countOwned(owner.id, tx)) >= MAX_OWNED_LOCATIONS) {
        throw new LocationValidationError('Location quota reached');
      }
      return this.locationRepository.create(
        {
          ...data,
          createdBy: owner.id,
          publicCoordinates: { latitude: city.latitude, longitude: city.longitude }
        },
        tx
      );
    });
  }

  async createCatalog(
    input: CreateLocationUseCaseInput & {
      publicCoordinates?: { latitude: number; longitude: number };
    }
  ): Promise<Location> {
    const { data } = await this.validate(input);
    const publicCoordinates =
      input.publicCoordinates ?? obfuscateCoordinates(data.exactCoordinates);
    if (!isValidCoordinates(publicCoordinates)) throw new InvalidCoordinatesError();
    return this.locationRepository.create({ ...data, publicCoordinates, createdBy: null });
  }

  private async validate(input: CreateLocationUseCaseInput) {
    if (!isValidCoordinates(input.exactCoordinates)) {
      throw new InvalidCoordinatesError();
    }

    const city = await this.cityProvider.findById(input.cityId);
    if (!city?.isActive) {
      throw new LocationValidationError('City is unavailable');
    }

    const countryCode = input.countryCode ?? city.countryCode;
    if (countryCode !== city.countryCode) {
      throw new LocationValidationError('Country does not match the city');
    }
    const country = await this.countryProvider.findByCode(countryCode);
    if (!country) {
      throw new LocationValidationError(`Country with code '${countryCode}' not found`);
    }
    if (
      input.districtId &&
      !(await this.locationRepository.districtBelongsToCity(input.districtId, city.id))
    ) {
      throw new LocationValidationError('District does not belong to the city');
    }

    return {
      city,
      data: {
        name: input.name,
        address: input.address,
        cityId: input.cityId,
        districtId: input.districtId,
        countryCode,
        exactCoordinates: input.exactCoordinates,
        provider: input.provider ?? 'manual',
        providerPlaceId: input.providerPlaceId ?? null
      }
    };
  }
}
