import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../../common/index.js';
import { buildStorageKey } from '../domain/index.js';
import type { StorageFacade } from './ports/storage.facade.js';

export type ImageScope = 'PROFILE' | 'EVENT';
export const maxImageUploadBytes = 5 * 1024 * 1024;
export const imageContentTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageContentType = (typeof imageContentTypes)[number];
const keyPattern = /^images\/([0-9a-f-]{36})\/(profile|event)\/[0-9a-f-]{36}\.webp$/;

export interface ImageOwnership {
  assertOwnedUrl(url: string, ownerId: string, scope: ImageScope): void;
}

export class ImageMediaService implements ImageOwnership {
  private readonly baseUrl: string;

  constructor(
    private readonly storage: StorageFacade,
    private readonly processImage: (body: Buffer, contentType: ImageContentType) => Promise<Buffer>,
    appUrl: string,
    private readonly signingSecret: string,
    private readonly isAttachedProfilePhoto: (ownerId: string, url: string) => Promise<boolean>,
    private readonly limit = maxImageUploadBytes
  ) {
    this.baseUrl = `${appUrl.replace(/\/+$/, '')}/api/v1/media/images`;
  }

  async upload(ownerId: string, scope: ImageScope, body: Buffer, contentType: ImageContentType) {
    if (body.length === 0) throw new AppError('Image body is required', 400);
    if (body.length > this.limit) throw new AppError('Image exceeds the upload limit', 413);
    const image = await this.processImage(body, contentType);
    if (image.length > this.limit)
      throw new AppError('Processed image exceeds the upload limit', 413);
    const key = buildStorageKey({
      entity: 'images',
      entityId: ownerId.toLowerCase(),
      kind: scope.toLowerCase(),
      extension: 'webp'
    });
    await this.storage.upload({ key, body: image, contentType: 'image/webp' });
    const token = `${Buffer.from(key).toString('base64url')}.${this.sign(key).toString('base64url')}`;
    const result = { url: `${this.baseUrl}/${token}`, contentType: 'image/webp' as const };
    if (scope === 'EVENT') return result;

    const previewUrl = await this.storage.getSignedDownloadUrl(key, { expiresInSeconds: 300 });
    return { ...result, previewUrl };
  }

  assertOwnedUrl(url: string, ownerId: string, scope: ImageScope): void {
    const token = url.startsWith(`${this.baseUrl}/`) ? url.slice(this.baseUrl.length + 1) : '';
    const image = this.parseToken(token);
    if (!image || image.ownerId !== ownerId.toLowerCase() || image.scope !== scope.toLowerCase()) {
      throw new AppError('Image must be uploaded by the current user for this purpose', 422);
    }
  }

  async download(token: string): Promise<string> {
    const image = this.parseToken(token);
    if (!image) throw new AppError('Image not found', 404);

    const { key, ownerId, scope } = image;
    if (scope === 'profile') {
      const attached = await this.isAttachedProfilePhoto(ownerId, `${this.baseUrl}/${token}`);
      if (!attached) throw new AppError('Image not found', 404);
      return this.storage.getSignedDownloadUrl(key, { expiresInSeconds: 60 });
    }
    return this.storage.getSignedDownloadUrl(key);
  }

  private parseToken(token: string) {
    if (!/^[\w-]{1,180}\.[\w-]{43}$/.test(token)) return null;
    const [encodedKey, signature] = token.split('.');
    const key = Buffer.from(encodedKey, 'base64url').toString('utf8');
    const match = key.match(keyPattern);
    if (!match || Buffer.from(key).toString('base64url') !== encodedKey) return null;
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== 32 || actual.toString('base64url') !== signature) return null;
    return timingSafeEqual(this.sign(key), actual)
      ? { key, ownerId: match[1], scope: match[2] }
      : null;
  }

  private sign(key: string): Buffer {
    return createHmac('sha256', this.signingSecret).update('media-image:').update(key).digest();
  }
}
