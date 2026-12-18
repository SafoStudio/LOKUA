import { LocationNotFoundError } from '../../domain/index.js';
import type { Location } from '../../domain/index.js';

interface ExactLocationReader {
  findExactById(id: string, viewerId: string): Promise<Location | null>;
}

export class FindExactLocationByIdUseCase {
  constructor(private readonly locations: ExactLocationReader) {}

  async execute(id: string, viewerId: string): Promise<Location> {
    const location = await this.locations.findExactById(id, viewerId);
    if (!location) throw new LocationNotFoundError(id);
    return location;
  }
}
