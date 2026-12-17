import type { CatalogLocation } from '../../domain/index.js';
import type { PublicLocationView } from '../../index.js';
import { toLocationProjection, LocationNotFoundError } from '../../domain/index.js';

export interface FindPublicLocationByIdInput {
  id: string;
}

export class FindPublicLocationByIdUseCase {
  constructor(
    private readonly locationRepository: {
      findDiscoverableById(id: string): Promise<CatalogLocation | null>;
    }
  ) {}

  async execute(input: FindPublicLocationByIdInput): Promise<PublicLocationView> {
    const location = await this.locationRepository.findDiscoverableById(input.id);
    if (!location) {
      throw new LocationNotFoundError(input.id);
    }
    return toLocationProjection(location, 'PUBLIC');
  }
}
