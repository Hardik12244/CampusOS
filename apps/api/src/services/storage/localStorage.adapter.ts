import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
import type { StorageAdapter, StorageUploadInput, StorageUploadResult } from "./storage.types.js";

export const LOCAL_UPLOADS_ROOT = path.resolve(import.meta.dirname, "../../../uploads");

function resolveSafeKeyPath(key: string): string {
  const normalized = path.posix.normalize(key).replace(/^\/+/, "");
  if (!normalized || normalized.startsWith("..") || normalized.includes("\0")) {
    throw new AppError(400, "INVALID_STORAGE_KEY", "Invalid storage key");
  }

  const targetPath = path.resolve(LOCAL_UPLOADS_ROOT, normalized);
  if (!targetPath.startsWith(`${LOCAL_UPLOADS_ROOT}${path.sep}`)) {
    throw new AppError(400, "INVALID_STORAGE_KEY", "Invalid storage path");
  }

  return targetPath;
}

export class LocalStorageAdapter implements StorageAdapter {
  async uploadObject(input: StorageUploadInput): Promise<StorageUploadResult> {
    const filePath = resolveSafeKeyPath(input.key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, input.buffer);

    const safeUrlKey = path.posix.normalize(input.key).replace(/^\/+/, "");
    return {
      key: safeUrlKey,
      url: input.visibility === "private" ? "" : `${env.apiPublicUrl}/uploads/${safeUrlKey}`,
    };
  }

  async readObject(key: string): Promise<Buffer> {
    try {
      const filePath = resolveSafeKeyPath(key);
      return await fs.readFile(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new AppError(404, "ATTACHMENT_FILE_NOT_FOUND", "Attachment file could not be found");
      }
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    try {
      const filePath = resolveSafeKeyPath(key);
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }
}
