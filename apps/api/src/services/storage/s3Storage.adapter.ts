import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "../../config/env.js";
import type { StorageAdapter, StorageUploadInput, StorageUploadResult } from "./storage.types.js";

export class S3StorageAdapter implements StorageAdapter {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor() {
    this.bucket = env.s3.bucket;
    this.publicBaseUrl = env.s3.publicBaseUrl;
    this.client = new S3Client({
      region: env.s3.region,
      ...(env.s3.endpoint ? { endpoint: env.s3.endpoint, forcePathStyle: true } : {}),
      credentials: {
        accessKeyId: env.s3.accessKeyId,
        secretAccessKey: env.s3.secretAccessKey,
      },
    });
  }

  async uploadObject(input: StorageUploadInput): Promise<StorageUploadResult> {
    const normalizedKey = input.key.replace(/^\/+/, "");

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: normalizedKey,
        Body: input.buffer,
        ContentType: input.contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );

    return {
      key: normalizedKey,
      url: `${this.publicBaseUrl}/${normalizedKey}`,
    };
  }

  async deleteObject(key: string): Promise<void> {
    const normalizedKey = key.replace(/^\/+/, "");
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: normalizedKey,
      }),
    );
  }
}
