import type { Repository } from 'typeorm';
import type {
  LocationRepository,
  CreateLocationInput,
  NearbyLocationResult
} from '../../../application/index.js';

import type { Location } from '../../../index.js';
import type { Coordinates, TransactionContext } from '../../../../../common/index.js';
import { toEntityManager } from '../../../../../common/index.js';
import { LocationEntity } from '../entities/location.entity.js';
import { DistrictEntity } from '../entities/district.entity.js';

import { discoverableLocation } from '../../../../../common/database/location-access.js';
import type { CatalogLocation } from '../../../domain/index.js';

const publicColumns = [
  'loc.id',
  'loc.name',
  'loc.cityId',
  'loc.districtId',
  'loc.countryCode',
  'loc.publicCoordinates'
];

export class LocationRepositoryAdapter implements LocationRepository {
  constructor(private readonly repository: Repository<LocationEntity>) {}

  async findById(id: string, tx?: TransactionContext): Promise<Location | null> {
    const repo = tx ? toEntityManager(tx).getRepository(LocationEntity) : this.repository;
    const entity = await repo.findOneBy({ id });
    return entity ? this.toDomain(entity) : null;
  }

  async findDiscoverableById(id: string): Promise<CatalogLocation | null> {
    const entity = await this.repository
      .createQueryBuilder('loc')
      .select(publicColumns)
      .where('loc.id = :id', { id })
      .andWhere(discoverableLocation)
      .getOne();
    return entity ? this.toCatalog(entity) : null;
  }

  async findExactById(id: string, viewerId: string): Promise<Location | null> {
    const entity = await this.repository
      .createQueryBuilder('loc')
      .where('loc.id = :id', { id })
      .andWhere(`(loc.created_by = :viewerId OR (${discoverableLocation}))`, { viewerId })
      .getOne();
    return entity ? this.toDomain(entity) : null;
  }

  countOwned(ownerId: string, tx: TransactionContext): Promise<number> {
    return toEntityManager(tx).getRepository(LocationEntity).countBy({ createdBy: ownerId });
  }

  async create(input: CreateLocationInput, tx?: TransactionContext): Promise<Location> {
    const repo = tx ? toEntityManager(tx).getRepository(LocationEntity) : this.repository;
    const entity = repo.create({
      name: input.name,
      address: input.address,
      cityId: input.cityId,
      districtId: input.districtId,
      countryCode: input.countryCode,
      coordinates: input.exactCoordinates,
      publicCoordinates: input.publicCoordinates,
      provider: input.provider,
      providerPlaceId: input.providerPlaceId,
      createdBy: input.createdBy,
      isPrivate: input.createdBy !== null
    });

    const saved = await repo.save(entity);
    return this.toDomain(saved);
  }

  districtBelongsToCity(districtId: string, cityId: string): Promise<boolean> {
    return this.repository.manager
      .getRepository(DistrictEntity)
      .existsBy({ id: districtId, cityId });
  }

  async findNearby(
    coordinates: Coordinates,
    radiusMeters: number,
    limit: number
  ): Promise<NearbyLocationResult[]> {
    const origin = 'ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography';
    const { entities, raw } = await this.repository
      .createQueryBuilder('loc')
      .select(publicColumns)
      .addSelect(`ST_Distance(loc.public_coordinates, ${origin})`, 'distance_meters')
      .where(`ST_DWithin(loc.public_coordinates, ${origin}, :radiusMeters)`, {
        ...coordinates,
        radiusMeters
      })
      .andWhere(discoverableLocation)
      .orderBy('distance_meters', 'ASC')
      .addOrderBy('loc.id', 'ASC')
      .limit(limit)
      .getRawAndEntities<{ distance_meters: number }>();

    return entities.map((entity, index) => ({
      location: this.toCatalog(entity),
      distanceMeters: Number(raw[index].distance_meters)
    }));
  }

  async findInBBox(
    minLat: number,
    minLng: number,
    maxLat: number,
    maxLng: number,
    limit: number
  ): Promise<CatalogLocation[]> {
    const entities = await this.repository
      .createQueryBuilder('loc')
      .select(publicColumns)
      .where(
        'ST_Intersects(loc.public_coordinates::geometry, ST_MakeEnvelope(:minLng, :minLat, :maxLng, :maxLat, 4326))',
        { minLng, minLat, maxLng, maxLat }
      )
      .andWhere(discoverableLocation)
      .orderBy('loc.created_at', 'DESC')
      .addOrderBy('loc.id', 'ASC')
      .limit(limit)
      .getMany();

    return entities.map((entity) => this.toCatalog(entity));
  }

  async search(query: string, cityId: string | null, limit: number): Promise<CatalogLocation[]> {
    const qb = this.repository
      .createQueryBuilder('loc')
      .select(publicColumns)
      .where('(loc.name ILIKE :q OR loc.address ILIKE :q)', {
        q: `%${query.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
      })
      .andWhere(discoverableLocation);

    if (cityId) qb.andWhere('loc.city_id = :cityId', { cityId });

    const entities = await qb
      .orderBy('loc.name', 'ASC')
      .addOrderBy('loc.id', 'ASC')
      .take(limit)
      .getMany();

    return entities.map((entity) => this.toCatalog(entity));
  }

  private toCatalog(entity: LocationEntity): CatalogLocation {
    const { id, name, cityId, districtId, countryCode, publicCoordinates } = entity;
    return { id, name, cityId, districtId, countryCode, publicCoordinates };
  }

  private toDomain(entity: LocationEntity): Location {
    return {
      id: entity.id,
      name: entity.name,
      address: entity.address,
      cityId: entity.cityId,
      districtId: entity.districtId,
      countryCode: entity.countryCode,
      exactCoordinates: entity.coordinates,
      publicCoordinates: entity.publicCoordinates,
      provider: entity.provider,
      providerPlaceId: entity.providerPlaceId,
      createdBy: entity.createdBy,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt
    };
  }
}
