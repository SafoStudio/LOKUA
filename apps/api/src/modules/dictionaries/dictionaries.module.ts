import type { DataSource } from 'typeorm';
import type { RequestHandler, Router } from 'express';
import { createAdminDictionary } from './application/admin-dictionary.js';
import {
  createAdminDictionariesRouter,
  createPublicDictionariesRouter
} from './presentation/http/dictionaries.routes.js';
import type {
  CityProvider,
  CountryProvider,
  InterestProvider,
  CategoryProvider
} from './application/index.js';
import {
  CityEntity,
  CountryEntity,
  InterestEntity,
  CategoryEntity,
  CityRepositoryAdapter,
  CountryRepositoryAdapter,
  InterestRepositoryAdapter,
  CategoryRepositoryAdapter
} from './infrastructure/index.js';

interface CreateDictionariesModuleDependencies {
  dataSource: DataSource;
}

export interface DictionariesModule {
  cities: CityProvider;
  countries: CountryProvider;
  interests: InterestProvider;
  categories: CategoryProvider;
  router: Router;
  createAdminRouter(requireAuth: RequestHandler, requireAdmin: RequestHandler): Router;
}

export function createDictionariesModule({
  dataSource
}: CreateDictionariesModuleDependencies): DictionariesModule {
  const cities: CityProvider = new CityRepositoryAdapter(dataSource.getRepository(CityEntity));

  const countries: CountryProvider = new CountryRepositoryAdapter(
    dataSource.getRepository(CountryEntity)
  );

  const interests = new InterestRepositoryAdapter(dataSource.getRepository(InterestEntity));

  const categories = new CategoryRepositoryAdapter(dataSource.getRepository(CategoryEntity));

  return {
    cities,
    countries,
    interests,
    categories,
    router: createPublicDictionariesRouter(categories, interests, cities),
    createAdminRouter: (requireAuth, requireAdmin) =>
      createAdminDictionariesRouter(
        createAdminDictionary(categories),
        createAdminDictionary(interests),
        requireAuth,
        requireAdmin
      )
  };
}
