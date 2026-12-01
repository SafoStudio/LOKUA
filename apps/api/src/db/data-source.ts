import { env } from '../config/env.js';
import { createDataSource } from './create-data-source.js';

export { createDataSource };
export const AppDataSource = createDataSource(env.DATABASE_URL);
