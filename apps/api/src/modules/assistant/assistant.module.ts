import type { RequestHandler } from 'express';
import type { DataSource } from 'typeorm';
import type { RequestRateLimitFactory } from '../../middlewares/request-rate-limit.js';
import type { CategoryProvider } from '../dictionaries/index.js';
import type { AccessService } from '../users/index.js';
import { PostgresGenerationGate } from '../../common/database/postgres-generation-gate.js';
import { env } from '../../config/env.js';
import { generateEventDraft } from './ollama-event-draft.js';
import { createAssistantRouter } from './presentation/http/assistant.routes.js';

export interface CreateAssistantModuleDependencies {
  dataSource: DataSource;
  baseUrl: string;
  requireAuth: RequestHandler;
  access: AccessService;
  categories: CategoryProvider;
  rateLimit?: RequestRateLimitFactory;
}

export function createAssistantModule({
  dataSource,
  baseUrl,
  requireAuth,
  access,
  categories,
  rateLimit
}: CreateAssistantModuleDependencies) {
  const generationGate = new PostgresGenerationGate(
    dataSource,
    env.CONTENT_MODERATION_MODE === 'enforce' ? 'assistant' : 'shared'
  );
  const router = createAssistantRouter({
    baseUrl,
    requireAuth,
    access,
    categories,
    rateLimit,
    generationGate,
    generateDraft: generateEventDraft
  });

  return { router };
}

export type AssistantModule = ReturnType<typeof createAssistantModule>;
