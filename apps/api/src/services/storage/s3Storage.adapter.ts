import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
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
        CacheControl:
          input.visibility === "private"
            ? "private, no-store"
            : "public, max-age=31536000, immutable",
      }),
    );

    return {
      key: normalizedKey,
      url: input.visibility === "private" ? "" : `${this.publicBaseUrl}/${normalizedKey}`,
    };
  }

  async readObject(key: string): Promise<Buffer> {
    const normalizedKey = key.replace(/^\/+/, "");
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: normalizedKey,
        }),
      );

      if (!response.Body) {
        throw new AppError(404, "ATTACHMENT_FILE_NOT_FOUND", "Attachment file could not be found");
      }

      const bytes = await response.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      if ((error as { name?: string }).name === "NoSuchKey") {
        throw new AppError(404, "ATTACHMENT_FILE_NOT_FOUND", "Attachment file could not be found");
      }
      throw error;
    }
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
