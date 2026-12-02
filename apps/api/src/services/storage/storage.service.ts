import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { validateAvatarBuffer } from "./imageValidation.js";
import { LocalStorageAdapter } from "./localStorage.adapter.js";
import { S3StorageAdapter } from "./s3Storage.adapter.js";
import type { StorageAdapter, StorageUploadResult } from "./storage.types.js";

function createStorageAdapter(): StorageAdapter {
  if (env.storageProvider === "s3") {
    return new S3StorageAdapter();
  }
  return new LocalStorageAdapter();
}

const storageAdapter = createStorageAdapter();

export async function uploadAvatarObject(params: {
  userId: string;
  buffer: Buffer;
  declaredMimeType?: string;
}): Promise<StorageUploadResult> {
  const validated = validateAvatarBuffer(params.buffer, params.declaredMimeType);
  const safeUserId = params.userId.replace(/[^a-zA-Z0-9_-]/g, "");
  const key = `avatars/${safeUserId}/${crypto.randomUUID()}.${validated.ext}`;

  return storageAdapter.uploadObject({
    key,
    buffer: params.buffer,
    contentType: validated.mimeType,
  });
}

export async function deleteAvatarObject(key: string | null | undefined): Promise<void> {
  if (!key) {
    return;
  }
  await storageAdapter.deleteObject(key);
}
