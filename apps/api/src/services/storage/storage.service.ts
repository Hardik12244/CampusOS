import crypto from "node:crypto";
import { env } from "../../config/env.js";
import {
  sanitizeOriginalFilename,
  validateAttachmentBuffer,
  validateAvatarBuffer,
  validateDeliverableBuffer,
  validateMessageAttachmentBuffer,
} from "./imageValidation.js";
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
    visibility: "public",
  });
}

export async function deleteAvatarObject(key: string | null | undefined): Promise<void> {
  if (!key) {
    return;
  }
  await storageAdapter.deleteObject(key);
}

export async function uploadUpiQrObject(params: {
  userId: string;
  buffer: Buffer;
  declaredMimeType?: string;
}): Promise<StorageUploadResult> {
  const validated = validateAvatarBuffer(params.buffer, params.declaredMimeType);
  const safeUserId = params.userId.replace(/[^a-zA-Z0-9_-]/g, "");
  const key = `upi-qrs/${safeUserId}/${crypto.randomUUID()}.${validated.ext}`;

  return storageAdapter.uploadObject({
    key,
    buffer: params.buffer,
    contentType: validated.mimeType,
    visibility: "public",
  });
}

export async function uploadDisputeEvidenceObject(params: {
  disputeId: string;
  buffer: Buffer;
  originalFilename: string;
  declaredMimeType?: string;
}): Promise<UploadedAttachmentMetadata> {
  const validated = validateAttachmentBuffer(params.buffer, params.declaredMimeType);
  const safeDisputeId = params.disputeId.replace(/[^a-zA-Z0-9_-]/g, "");
  const key = `disputes/${safeDisputeId}/${crypto.randomUUID()}.${validated.ext}`;

  await storageAdapter.uploadObject({
    key,
    buffer: params.buffer,
    contentType: validated.mimeType,
    visibility: "private",
  });

  return {
    key,
    originalFilename: sanitizeOriginalFilename(params.originalFilename),
    mimeType: validated.mimeType,
    sizeBytes: params.buffer.length,
  };
}

export interface UploadedAttachmentMetadata {
  key: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface UploadedMessageAttachmentMetadata extends UploadedAttachmentMetadata {
  isImage: boolean;
}

export async function uploadAssignmentAttachmentObject(params: {
  requestId: string;
  buffer: Buffer;
  originalFilename: string;
  declaredMimeType?: string;
}): Promise<UploadedAttachmentMetadata> {
  const validated = validateAttachmentBuffer(params.buffer, params.declaredMimeType);
  const safeRequestId = params.requestId.replace(/[^a-zA-Z0-9_-]/g, "");
  const key = `assignments/${safeRequestId}/${crypto.randomUUID()}.${validated.ext}`;

  await storageAdapter.uploadObject({
    key,
    buffer: params.buffer,
    contentType: validated.mimeType,
    visibility: "private",
  });

  return {
    key,
    originalFilename: sanitizeOriginalFilename(params.originalFilename),
    mimeType: validated.mimeType,
    sizeBytes: params.buffer.length,
  };
}

export async function uploadJobDeliverableObject(params: {
  jobId: string;
  versionNumber: number;
  buffer: Buffer;
  originalFilename: string;
  declaredMimeType?: string;
}): Promise<UploadedAttachmentMetadata> {
  const validated = validateDeliverableBuffer(
    params.buffer,
    params.originalFilename,
    params.declaredMimeType,
  );
  const safeJobId = params.jobId.replace(/[^a-zA-Z0-9_-]/g, "");
  const key = `job-submissions/${safeJobId}/v${params.versionNumber}/${crypto.randomUUID()}.${validated.ext}`;

  await storageAdapter.uploadObject({
    key,
    buffer: params.buffer,
    contentType: validated.mimeType,
    visibility: "private",
  });

  return {
    key,
    originalFilename: sanitizeOriginalFilename(params.originalFilename),
    mimeType: validated.mimeType,
    sizeBytes: params.buffer.length,
  };
}

export async function uploadMessageAttachmentObject(params: {
  conversationId: string;
  buffer: Buffer;
  originalFilename: string;
  declaredMimeType?: string;
}): Promise<UploadedMessageAttachmentMetadata> {
  const validated = validateMessageAttachmentBuffer(
    params.buffer,
    params.originalFilename,
    params.declaredMimeType,
  );
  const safeConversationId = params.conversationId.replace(/[^a-zA-Z0-9_-]/g, "");
  const key = `messages/${safeConversationId}/${crypto.randomUUID()}.${validated.ext}`;

  await storageAdapter.uploadObject({
    key,
    buffer: params.buffer,
    contentType: validated.mimeType,
    visibility: "private",
  });

  return {
    key,
    originalFilename: sanitizeOriginalFilename(params.originalFilename),
    mimeType: validated.mimeType,
    sizeBytes: params.buffer.length,
    isImage: validated.isImage,
  };
}

export async function readStoredObject(key: string): Promise<Buffer> {
  return storageAdapter.readObject(key);
}

export async function deleteStoredObject(key: string | null | undefined): Promise<void> {
  if (!key) {
    return;
  }
  await storageAdapter.deleteObject(key);
}
