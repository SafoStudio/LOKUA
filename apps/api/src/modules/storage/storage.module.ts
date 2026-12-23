import { env } from '../../config/env.js';
import type { RequestHandler } from 'express';
import type { RequestRateLimitFactory } from '../../middlewares/request-rate-limit.js';
import {
  UploadFileUseCase,
  DeleteFileUseCase,
  GetSignedDownloadUrlUseCase,
  GetSignedUploadUrlUseCase
} from './application/index.js';
import type { StorageFacade } from './application/index.js';
import { S3StorageService } from './infrastructure/index.js';
import { ImageMediaService, maxImageUploadBytes } from './application/image-media.service.js';
import { processImage } from './infrastructure/process-image.js';
import { createImageMediaRouter } from './presentation/http/image-media.routes.js';
import type { DataSource } from 'typeorm';
import { ImageCleanupStore } from './infrastructure/image-cleanup.store.js';
import { startBatchWorker } from '../../common/index.js';

export function createStorageModule() {
  const storage = new S3StorageService({
    endpoint: env.STORAGE_ENDPOINT,
    ...(env.STORAGE_PUBLIC_ENDPOINT ? { publicEndpoint: env.STORAGE_PUBLIC_ENDPOINT } : {}),
    region: env.STORAGE_REGION,
    bucket: env.STORAGE_BUCKET,
    accessKeyId: env.STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
    forcePathStyle: env.STORAGE_FORCE_PATH_STYLE
  });

  const uploadFile = new UploadFileUseCase(storage, env.STORAGE_MAX_UPLOAD_BYTES);
  const deleteFile = new DeleteFileUseCase(storage);
  const getSignedDownloadUrl = new GetSignedDownloadUrlUseCase(storage, env.STORAGE_SIGNED_URL_TTL);
  const getSignedUploadUrl = new GetSignedUploadUrlUseCase(storage, env.STORAGE_SIGNED_URL_TTL);

  const facade: StorageFacade = {
    upload: (input) => uploadFile.execute(input),
    delete: (key) => deleteFile.execute(key),
    getSignedDownloadUrl: (key, options) =>
      getSignedDownloadUrl.execute({
        key,
        expiresInSeconds: options?.expiresInSeconds
      }),
    getSignedUploadUrl: (key, contentType, options) =>
      getSignedUploadUrl.execute({
        key,
        contentType,
        expiresInSeconds: options?.expiresInSeconds
      })
  };

  return {
    startImageCleanupWorker(dataSource: DataSource) {
      const cleanup = new ImageCleanupStore(dataSource, storage, env.STORAGE_IMAGE_CLEANUP_DRY_RUN);
      return startBatchWorker(() => cleanup.processBatch(), 60_000, 'Image cleanup failed');
    },
    storage: facade,
    deleteAccountImages: storage.deleteAccountImages.bind(storage),
    createImageMedia(
      requireAuth: RequestHandler,
      isAttachedProfilePhoto: (ownerId: string, url: string) => Promise<boolean>,
      rateLimit?: RequestRateLimitFactory
    ) {
      const limit = Math.min(maxImageUploadBytes, env.STORAGE_MAX_UPLOAD_BYTES);
      const images = new ImageMediaService(
        facade,
        processImage,
        env.APP_URL,
        env.STORAGE_IMAGE_SIGNING_SECRET ?? env.JWT_ACCESS_SECRET,
        isAttachedProfilePhoto,
        limit
      );
      return { images, router: createImageMediaRouter(requireAuth, images, limit, rateLimit) };
    }
  };
}

export type StorageModule = ReturnType<typeof createStorageModule>;
