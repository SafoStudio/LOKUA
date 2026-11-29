import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type {
  SignedUrlOptions,
  StorageService,
  UploadFileInput,
  UploadFileResult
} from '../application/index.js';

export interface S3StorageServiceOptions {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export class S3StorageService implements StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(options: S3StorageServiceOptions) {
    this.bucket = options.bucket;
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region,
      forcePathStyle: options.forcePathStyle,
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey
      }
    });
  }

  async upload(input: UploadFileInput): Promise<UploadFileResult> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType
      })
    );
    return { key: input.key };
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async deleteAccountImages(ownerId: string): Promise<void> {
    const prefix = `images/${ownerId.toLowerCase()}/`;
    const seenTokens = new Set<string>();
    let continuationToken: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken
        })
      );
      const next = page.NextContinuationToken;
      if (page.IsTruncated === true && next && !seenTokens.has(next)) {
        seenTokens.add(next);
      } else if (page.IsTruncated !== false || next !== undefined) {
        throw new Error('Storage returned an invalid account image listing');
      }
      const objects = page.Contents ?? [];
      if (page.KeyCount !== undefined && page.KeyCount !== objects.length) {
        throw new Error('Storage returned an invalid account image count');
      }
      for (const object of objects) {
        if (!object.Key?.startsWith(prefix)) {
          throw new Error('Storage returned an invalid account image key');
        }
        await this.delete(object.Key);
      }
      continuationToken = next;
    } while (continuationToken);
  }

  async getSignedDownloadUrl(key: string, options: SignedUrlOptions): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: options.expiresInSeconds
    });
  }

  async getSignedUploadUrl(
    key: string,
    contentType: string,
    options: SignedUrlOptions
  ): Promise<string> {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      { expiresIn: options.expiresInSeconds }
    );
  }
}
