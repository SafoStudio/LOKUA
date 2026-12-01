import type { TransactionContext } from '../../../../../common/index.js';
import type { CreateLocationProviderInput } from '../../../application/ports/location.provider.js';
import type { LocationProvider } from '../../../application/ports/location.provider.js';
import type { CreateLocationUseCase } from '../../../application/use-cases/create-location.use-case.js';
import type { Location } from '../../../domain/models/location.js';
import type { PublicLocationView } from '../../../domain/models/location.js';
import { toLocationProjection } from '../../../domain/models/location.js';
import type { LocationRepositoryAdapter } from './location.repository.adapter.js';

export class LocationProviderAdapter implements LocationProvider {
  constructor(
    private readonly locationRepository: Pick<
      LocationRepositoryAdapter,
      'findById' | 'findDiscoverableById'
    >,
    private readonly createLocation: CreateLocationUseCase
  ) {}

  findById(id: string, tx?: TransactionContext): Promise<Location | null> {
    return this.locationRepository.findById(id, tx);
  }

  async findPublicById(id: string): Promise<PublicLocationView | null> {
    const location = await this.locationRepository.findDiscoverableById(id);
    return location ? toLocationProjection(location, 'PUBLIC') : null;
  }

  create(input: CreateLocationProviderInput): Promise<Location> {
    return this.createLocation.execute(input);
  }
}
