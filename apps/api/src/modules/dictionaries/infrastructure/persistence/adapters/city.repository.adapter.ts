import type { Repository } from 'typeorm';
import type { TransactionContext } from '../../../../../common/index.js';
import { toEntityManager } from '../../../../../common/index.js';
import type { City, CityProvider } from '../../../application/index.js';
import { CityEntity } from '../entities/city.entity.js';

export class CityRepositoryAdapter implements CityProvider {
  constructor(private readonly repo: Repository<CityEntity>) {}

  async findById(id: string, tx?: TransactionContext): Promise<City | null> {
    const repo = tx ? toEntityManager(tx).getRepository(CityEntity) : this.repo;
    const entity = await repo.findOne({
      where: { id },
      ...(tx ? { lock: { mode: 'pessimistic_read' as const } } : {})
    });
    return entity ? this.toDomain(entity) : null;
  }

  async findBySlug(slug: string, countryCode: string): Promise<City | null> {
    const entity = await this.repo.findOne({ where: { slug, country_code: countryCode } });
    return entity ? this.toDomain(entity) : null;
  }

  async listActive(): Promise<City[]> {
    const entities = await this.repo.find({
      where: { is_active: true },
      order: { name: 'ASC', country_code: 'ASC', id: 'ASC' }
    });
    return entities.map((e) => this.toDomain(e));
  }

  private toDomain(entity: CityEntity): City {
    return {
      id: entity.id,
      countryCode: entity.country_code,
      name: entity.name,
      slug: entity.slug,
      latitude: entity.latitude,
      longitude: entity.longitude,
      bbox: entity.bbox,
      timezone: entity.timezone,
      isActive: entity.is_active
    };
  }
}
