import type { Request, Response } from 'express';
import { AppError } from '../../../../common/index.js';
import type {
  CreateLocationUseCase,
  FindPublicLocationByIdUseCase,
  SearchLocationsNearbyUseCase,
  SearchLocationsInBBoxUseCase,
  GeocodeAddressUseCase,
  ReverseGeocodeUseCase
} from '../../application/index.js';

import type { FindExactLocationByIdUseCase } from '../../application/index.js';
import type { LocationRepository } from '../../application/index.js';
import { toLocationProjection } from '../../domain/index.js';
import { toLocationView } from './location.view.js';
import { toGeocodeView } from './geocode.view.js';
import type { NearbyQuery, BBoxQuery } from './geolocation.schema.js';

interface GeolocationControllerDependencies {
  searchCatalog: LocationRepository['search'];
  createLocation: CreateLocationUseCase;
  findExactById: FindExactLocationByIdUseCase;
  findPublicLocationById: FindPublicLocationByIdUseCase;
  searchNearby: SearchLocationsNearbyUseCase;
  searchInBBox: SearchLocationsInBBoxUseCase;
  geocodeAddress: GeocodeAddressUseCase;
  reverseGeocode: ReverseGeocodeUseCase;
}

export function createGeolocationController({
  createLocation,
  searchCatalog,
  findExactById,
  findPublicLocationById,
  searchNearby,
  searchInBBox,
  geocodeAddress,
  reverseGeocode
}: GeolocationControllerDependencies) {
  return {
    async create(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new AppError('Authentication required', 401);
      const location = await createLocation.execute(
        {
          ...req.body,
          districtId: req.body.districtId ?? null
        },
        req.user
      );
      res.set('Cache-Control', 'private, no-store');
      res.status(201).json({ data: toLocationView(location) });
    },

    async getById(req: Request, res: Response): Promise<void> {
      const precision = (req.query.precision as 'EXACT' | 'PUBLIC') ?? 'PUBLIC';
      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      res.set('Cache-Control', 'private, no-store');

      if (precision === 'EXACT') {
        if (!req.user) throw new AppError('Authentication required', 401);
        const location = await findExactById.execute(id, req.user.id);
        res.status(200).json({ data: toLocationView(location) });
        return;
      }

      const location = await findPublicLocationById.execute({ id });
      res.status(200).json({ data: location });
    },

    async suggestions(res: Response, query: string, cityId: string) {
      const rows = await searchCatalog(query, cityId, 8);
      res
        .set('Cache-Control', 'private, no-store')
        .json({ data: rows.map((row) => toLocationProjection(row, 'PUBLIC')) });
    },
    async nearby(_req: Request, res: Response, query: NearbyQuery): Promise<void> {
      const { latitude, longitude, radiusMeters, limit } = query;

      const results = await searchNearby.execute({
        coordinates: { latitude, longitude },
        radiusMeters,
        limit
      });

      res.status(200).json({ data: results });
    },

    async inBBox(_req: Request, res: Response, query: BBoxQuery): Promise<void> {
      const results = await searchInBBox.execute(query);

      res.status(200).json({ data: results });
    },

    async geocode(req: Request, res: Response): Promise<void> {
      res.set('Cache-Control', 'private, no-store');
      const result = await geocodeAddress.execute(req.body);

      if (!result) throw new AppError('Address could not be geocoded', 404);

      res.status(200).json({ data: toGeocodeView(result) });
    },

    async reverse(req: Request, res: Response): Promise<void> {
      res.set('Cache-Control', 'private, no-store');
      const result = await reverseGeocode.execute(req.body);

      if (!result) throw new AppError('Coordinates could not be reverse-geocoded', 404);

      res.status(200).json({ data: toGeocodeView(result) });
    }
  };
}

export type GeolocationController = ReturnType<typeof createGeolocationController>;
