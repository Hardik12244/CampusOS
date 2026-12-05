import path from "node:path";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";

export interface ValidatedImage {
  ext: "jpg" | "png" | "webp";
  mimeType: "image/jpeg" | "image/png" | "image/webp";
}

export interface ValidatedAttachment {
  ext: "pdf" | "jpg" | "png" | "webp";
  mimeType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
}

function detectImageType(buffer: Buffer): ValidatedImage | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mimeType: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mimeType: "image/png" };
  }

  // WebP: "RIFF" .... "WEBP"
  const riff = buffer.subarray(0, 4).toString("ascii");
  const webp = buffer.subarray(8, 12).toString("ascii");
  if (riff === "RIFF" && webp === "WEBP") {
    return { ext: "webp", mimeType: "image/webp" };
  }

  return null;
}

function detectPdfType(buffer: Buffer): boolean {
  if (buffer.length < 5) {
    return false;
  }
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}

export function validateAvatarBuffer(buffer: Buffer, declaredMime?: string): ValidatedImage {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, "INVALID_IMAGE", "Uploaded image file is empty");
  }

  if (buffer.length > env.avatarMaxBytes) {
    throw new AppError(
      400,
      "IMAGE_TOO_LARGE",
      `Profile picture must be ${Math.floor(env.avatarMaxBytes / (1024 * 1024))} MB or smaller`,
    );
  }

  const detected = detectImageType(buffer);
  if (!detected) {
    throw new AppError(
      400,
      "UNSUPPORTED_IMAGE_TYPE",
      "Only valid JPEG, PNG, and WebP images are allowed",
    );
  }

  const allowedDeclared = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
  if (declaredMime && !allowedDeclared.has(declaredMime.toLowerCase())) {
    throw new AppError(
      400,
      "UNSUPPORTED_IMAGE_TYPE",
      "Only valid JPEG, PNG, and WebP images are allowed",
    );
  }

  return detected;
}

export function validateAttachmentBuffer(
  buffer: Buffer,
  declaredMime?: string,
): ValidatedAttachment {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, "INVALID_ATTACHMENT", "Uploaded attachment file is empty");
  }

  if (buffer.length > env.attachmentMaxBytes) {
    const maxMb = Math.max(1, Math.floor(env.attachmentMaxBytes / (1024 * 1024)));
    throw new AppError(
      400,
      "ATTACHMENT_TOO_LARGE",
      `Each attachment must be ${maxMb} MB or smaller`,
    );
  }

  const normalizedDeclared = declaredMime?.toLowerCase().trim();
  const allowedDeclared = new Set([
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
  ]);
  if (normalizedDeclared && !allowedDeclared.has(normalizedDeclared)) {
    throw new AppError(
      400,
      "UNSUPPORTED_ATTACHMENT_TYPE",
      "Only PDF, JPEG, PNG, and WebP attachments are allowed",
    );
  }

  if (detectPdfType(buffer)) {
    if (normalizedDeclared && normalizedDeclared !== "application/pdf") {
      throw new AppError(
        400,
        "UNSUPPORTED_ATTACHMENT_TYPE",
        "Attachment content does not match declared file type",
      );
    }
    return { ext: "pdf", mimeType: "application/pdf" };
  }

  const detectedImage = detectImageType(buffer);
  if (detectedImage) {
    if (
      normalizedDeclared &&
      normalizedDeclared !== detectedImage.mimeType &&
      !(normalizedDeclared === "image/jpg" && detectedImage.mimeType === "image/jpeg")
    ) {
      throw new AppError(
        400,
        "UNSUPPORTED_ATTACHMENT_TYPE",
        "Attachment content does not match declared file type",
      );
    }
    return detectedImage;
  }

  throw new AppError(
    400,
    "UNSUPPORTED_ATTACHMENT_TYPE",
    "Only valid PDF, JPEG, PNG, and WebP files are allowed",
  );
}

export function sanitizeOriginalFilename(rawName: string): string {
  const baseName = path.basename(rawName || "attachment");
  const cleaned = baseName
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f"\\/:*?<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim();

  const safe = cleaned || "attachment";
  return safe.slice(0, 120);
}
