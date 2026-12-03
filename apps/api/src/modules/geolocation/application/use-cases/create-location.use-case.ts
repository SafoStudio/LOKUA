import type { LocationRepository } from '../ports/location.repository.js';
import type { Location } from '../../domain/models/location.js';
import type { CityProvider, CountryProvider } from '../../../dictionaries/index.js';
import type { UserProvider } from '../../../users/index.js';
import { isValidCoordinates } from '../../domain/utils/coordinates.js';
import { obfuscateCoordinates } from '../../domain/utils/coordinates.js';
import { InvalidCoordinatesError } from '../../domain/errors.js';
import { LocationValidationError } from '../../domain/errors.js';
import type { TextModeration } from '../../../moderation/index.js';

export interface CreateLocationUseCaseInput {
  name: string;
  address: string;
  cityId: string;
  districtId: string | null;
  countryCode?: string;
  exactCoordinates: { latitude: number; longitude: number };
  publicCoordinates?: { latitude: number; longitude: number };
  provider?: string;
  providerPlaceId?: string | null;
  createdBy: string | null;
}

export class CreateLocationUseCase {
  constructor(
    private readonly locationRepository: LocationRepository,
    private readonly cityProvider: CityProvider,
    private readonly countryProvider: CountryProvider,
    private readonly userProvider: UserProvider,
    private readonly textModeration?: TextModeration
  ) {}

  async execute(input: CreateLocationUseCaseInput): Promise<Location> {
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

    if (input.createdBy) {
      const user = await this.userProvider.findById(input.createdBy);
      if (user?.status !== 'ACTIVE') {
        throw new LocationValidationError('Location owner is unavailable');
      }
    }

    let publicCoordinates: { latitude: number; longitude: number };
    if (input.publicCoordinates) {
      if (!isValidCoordinates(input.publicCoordinates)) {
        throw new InvalidCoordinatesError(
          'Invalid public coordinates. Latitude must be in [-90, 90], Longitude in [-180, 180]'
        );
      }
      publicCoordinates = input.publicCoordinates;
    } else {
      publicCoordinates = obfuscateCoordinates(input.exactCoordinates);
    }

    if (input.createdBy)
      await this.textModeration?.assertAllowed(input.createdBy, {
        name: input.name,
        address: input.address
      });
    return this.locationRepository.create({
      name: input.name,
      address: input.address,
      cityId: input.cityId,
      districtId: input.districtId,
      countryCode,
      exactCoordinates: input.exactCoordinates,
      publicCoordinates,
      provider: input.provider ?? 'manual',
      providerPlaceId: input.providerPlaceId ?? null,
      createdBy: input.createdBy
    });
  }
}
