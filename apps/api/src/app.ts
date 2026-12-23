import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { logger } from './common/index.js';
import { env } from './config/env.js';
import { notFound, errorHandler } from './middlewares/index.js';
import { createDocsRouter } from './docs/index.js';
import { requireTrustedCookieOrigin } from './modules/auth/index.js';
import { safeError } from './common/safe-error.js';
import { randomUUID } from 'node:crypto';
import { createBrowserDiagnosticsRouter } from './middlewares/browser-diagnostics.js';

interface AppDependencies {
  httpLogger?: typeof logger;
  readiness?: () => Promise<boolean>;
  assistantRouter?: express.Router;
  authRouter: express.Router;
  onboardingRouter?: express.Router;
  geolocationRouter?: express.Router;
  adminUsersRouter?: express.Router;
  dictionariesRouter?: express.Router;
  eventsRouter: express.Router;
  profilesRouter?: express.Router;
  notificationsRouter?: express.Router;
  reportsRouter?: express.Router;
  imageMediaRouter?: express.Router;
  profilePhotosRouter?: express.Router;
  profileSettingsRouter?: express.Router;
  userBlocksRouter?: express.Router;
  accountDeletionRouter?: express.Router;
}

const API_PREFIX = '/api/v1';

export function createApp({
  httpLogger = logger,
  readiness = async () => false,
  assistantRouter,
  authRouter,
  onboardingRouter,
  geolocationRouter,
  adminUsersRouter,
  dictionariesRouter,
  eventsRouter,
  profilesRouter,
  notificationsRouter,
  reportsRouter,
  imageMediaRouter,
  profilePhotosRouter,
  profileSettingsRouter,
  userBlocksRouter,
  accountDeletionRouter
}: AppDependencies) {
  const app = express();
  if (env.TRUST_PROXY_HOPS > 0) app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(
    pinoHttp({
      logger: httpLogger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-ID', id);
        return id;
      },

      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-api-key"]'],
        censor: '[REDACTED]'
      },

      serializers: {
        err: safeError,
        req: (req) => ({
          id: req.id,
          method: req.method,
          remoteAddress: req.remoteAddress
        }),

        res: (res) => ({
          statusCode: res.statusCode
        })
      },

      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';

        return env.LOG_HTTP ? 'info' : 'silent';
      },

      customSuccessMessage: (req, res) => `${req.method} ${res.statusCode}`,

      customErrorMessage: (req, res) => `${req.method} ${res.statusCode}`
    })
  );

  app.use(helmet());

  app.use(
    cors({
      origin: [new URL(env.APP_URL).origin, new URL(env.CLIENT_URL).origin],
      credentials: true,
      exposedHeaders: ['X-Request-ID']
    })
  );

  app.use(cookieParser());
  app.use(API_PREFIX, requireTrustedCookieOrigin);
  if (imageMediaRouter) app.use(`${API_PREFIX}/media`, imageMediaRouter);
  app.use(`${API_PREFIX}/diagnostics`, createBrowserDiagnosticsRouter(httpLogger));
  app.use(express.json());

  app.get('/favicon.ico', (_req, res) => res.status(204).end());

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'lokua-api',
      timestamp: new Date().toISOString()
    });
  });

  app.get('/openapi.json', (_req, res) => res.redirect('/docs/openapi.json'));
  app.get('/ready', async (_req, res) => {
    let ready = false;
    try {
      ready = await readiness();
    } catch {
      /* Dependency details stay private. */
    }
    res
      .set('Cache-Control', 'no-store')
      .status(ready ? 200 : 503)
      .json({ status: ready ? 'ok' : 'unavailable' });
  });
  app.get('/openapi.yaml', (_req, res) => res.redirect('/docs/openapi.yaml'));
  app.use('/docs', createDocsRouter());

  app.use(`${API_PREFIX}/auth`, authRouter);
  if (assistantRouter) app.use(`${API_PREFIX}/assistant`, assistantRouter);
  if (accountDeletionRouter) app.use(`${API_PREFIX}/auth`, accountDeletionRouter);
  if (onboardingRouter) app.use(`${API_PREFIX}/onboarding`, onboardingRouter);
  if (geolocationRouter) app.use(`${API_PREFIX}/geo`, geolocationRouter);
  if (adminUsersRouter) app.use(`${API_PREFIX}/admin`, adminUsersRouter);
  if (dictionariesRouter) app.use(`${API_PREFIX}/dictionaries`, dictionariesRouter);
  if (eventsRouter) app.use(`${API_PREFIX}/events`, eventsRouter);
  if (profilesRouter) app.use(`${API_PREFIX}/users`, profilesRouter);
  if (notificationsRouter) app.use(`${API_PREFIX}/notifications`, notificationsRouter);
  if (reportsRouter) app.use(`${API_PREFIX}/reports`, reportsRouter);
  if (profilePhotosRouter) app.use(`${API_PREFIX}/users/me/photos`, profilePhotosRouter);
  if (profileSettingsRouter) app.use(`${API_PREFIX}/users/me/profile`, profileSettingsRouter);
  if (userBlocksRouter) app.use(`${API_PREFIX}/users/me/blocks`, userBlocksRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
