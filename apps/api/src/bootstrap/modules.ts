import type { DataSource } from 'typeorm';
import { Router } from 'express';
import { env } from '../config/env.js';
import { createAssistantModule } from '../modules/assistant/index.js';
import { AppError, startBatchWorker } from '../common/index.js';
import { createDictionariesModule } from '../modules/dictionaries/index.js';
import {
  createProfilePhotosRouter,
  ProfilePhotosService,
  createProfileSettingsRouter,
  createUserBlocksRouter,
  createUsersModule,
  ProfileSettingsService
} from '../modules/users/index.js';
import { createAuthModule } from '../modules/auth/index.js';
import { createStorageModule } from '../modules/storage/index.js';
import { createGeolocationModule } from '../modules/geolocation/index.js';
import { createEventsModule } from '../modules/events/index.js';
import { createModerationModule } from '../modules/moderation/index.js';
import { createNotificationsModule } from '../modules/notifications/index.js';
import { createOnboardingModule } from '../modules/onboarding/index.js';

export function createModules(dataSource: DataSource) {
  const dictionariesModule = createDictionariesModule({ dataSource });
  const usersModule = createUsersModule({ dataSource });

  const authModule = createAuthModule({
    dataSource,
    users: usersModule.authUsers,
    access: usersModule.access,
    profiles: usersModule.profiles
  });

  const storageModule = createStorageModule();
  const imageMedia = storageModule.createImageMedia(
    authModule.requireAuth,
    (ownerId, url) => usersModule.photos.isAttached(ownerId, url),
    authModule.rateLimit
  );
  const profilePhotosRouter = createProfilePhotosRouter(
    authModule.requireAuth,
    new ProfilePhotosService(usersModule.photos, (url, userId) =>
      imageMedia.images.assertOwnedUrl(url, userId, 'PROFILE')
    )
  );

  const notificationsModule = createNotificationsModule({
    dataSource,
    requireAuth: authModule.requireAuth,
    sendEmail: authModule.sendNotificationEmail,
    accountRecoveryLink: authModule.createAccountRecoveryLink
  });

  const moderationModule = createModerationModule({
    dataSource,
    users: usersModule.users,
    authUsers: usersModule.authUsers,
    access: usersModule.access,
    blocks: usersModule.blocks,
    notifications: notificationsModule.publisher,
    requireAuth: authModule.requireAuth,
    requireRole: authModule.requireRole,
    textModerationUrl:
      env.CONTENT_MODERATION_MODE === 'enforce' ? env.ASSISTANT_OLLAMA_URL : undefined
  });
  const adminUsersRouter = Router();
  adminUsersRouter.use(
    dictionariesModule.createAdminRouter(authModule.requireAuth, authModule.requireRole('ADMIN'))
  );
  adminUsersRouter.use(moderationModule.adminUsersRouter);

  const onboardingModule = createOnboardingModule({
    dataSource,
    onboardingUsers: usersModule.onboarding,
    cities: dictionariesModule.cities,
    interests: dictionariesModule.interests,
    audit: moderationModule.audit,
    requireAuth: authModule.requireAuth,
    images: imageMedia.images,
    textModeration: moderationModule.textModeration
  });

  const geolocationModule = createGeolocationModule({
    dataSource,
    cities: dictionariesModule.cities,
    countries: dictionariesModule.countries,
    users: usersModule.authUsers,
    requireAuth: authModule.requireAuth,
    rateLimit: authModule.rateLimit,
    textModeration: moderationModule.textModeration ?? {
      async assertAllowed() {
        if (env.CONTENT_MODERATION_MODE !== 'off') {
          throw new AppError('Location moderation is unavailable', 503);
        }
      }
    }
  });

  const eventsModule = createEventsModule({
    cities: dictionariesModule.cities,
    profiles: usersModule.profiles,
    blocks: usersModule.blocks,
    authUsers: usersModule.authUsers,
    categories: dictionariesModule.categories,
    locations: geolocationModule.locations,
    dataSource,
    access: usersModule.access,
    optionalAuth: authModule.optionalAuth,
    requireAuth: authModule.requireAuth,
    notifications: notificationsModule.publisher,
    images: imageMedia.images,
    rateLimit: authModule.rateLimit,
    textModeration: moderationModule.textModeration
  });

  const accountDeletion = usersModule.createAccountDeletion(
    eventsModule,
    notificationsModule.publisher,
    storageModule.deleteAccountImages
  );

  return {
    assistantRouter: env.ASSISTANT_OLLAMA_URL
      ? createAssistantModule({
          dataSource,
          baseUrl: env.ASSISTANT_OLLAMA_URL,
          requireAuth: authModule.requireAuth,
          access: usersModule.access,
          categories: dictionariesModule.categories,
          rateLimit: authModule.rateLimit
        }).router
      : undefined,
    dictionaries: dictionariesModule,
    users: usersModule,
    auth: authModule,
    accountDeletionRouter: authModule.createAccountDeletionRouter(accountDeletion),
    startAccountDeletionWorker: () =>
      startBatchWorker(() => accountDeletion.finalizeNext(), 60_000, 'Account deletion failed'),
    storage: { ...storageModule, imageMediaRouter: imageMedia.router },
    profilePhotosRouter,
    profileSettingsRouter: createProfileSettingsRouter(
      authModule.requireAuth,
      usersModule.profiles,
      new ProfileSettingsService(
        usersModule.profileSettings,
        dictionariesModule.cities,
        dictionariesModule.interests,
        moderationModule.textModeration
      )
    ),
    userBlocksRouter: createUserBlocksRouter(authModule.requireAuth, usersModule.blockSettings),
    moderation: { ...moderationModule, adminUsersRouter },
    onboarding: onboardingModule,
    geolocation: geolocationModule,
    events: eventsModule,
    notifications: notificationsModule
  };
}
