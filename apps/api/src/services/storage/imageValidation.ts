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

export interface ValidatedDeliverable {
  ext: "pdf" | "doc" | "docx" | "ppt" | "pptx" | "jpg" | "png";
  mimeType:
    | "application/pdf"
    | "application/msword"
    | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    | "application/vnd.ms-powerpoint"
    | "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    | "image/jpeg"
    | "image/png";
}

export interface ValidatedMessageAttachment {
  ext: "pdf" | "doc" | "docx" | "ppt" | "pptx" | "jpg" | "png" | "webp";
  mimeType: string;
  isImage: boolean;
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

function isZipContainer(buffer: Buffer): boolean {
  if (buffer.length < 4) {
    return false;
  }
  // ZIP Local File Header: PK\x03\x04
  return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
}

function isOle2CompoundContainer(buffer: Buffer): boolean {
  if (buffer.length < 8) {
    return false;
  }
  // Legacy Microsoft Office OLE2 magic: D0 CF 11 E0 A1 B1 1A E1
  return (
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1
  );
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

const DELIVERABLE_MIME_BY_EXT: Record<
  ValidatedDeliverable["ext"],
  { mimeType: ValidatedDeliverable["mimeType"]; allowedDeclared: string[] }
> = {
  pdf: {
    mimeType: "application/pdf",
    allowedDeclared: ["application/pdf"],
  },
  doc: {
    mimeType: "application/msword",
    allowedDeclared: ["application/msword"],
  },
  docx: {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    allowedDeclared: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  },
  ppt: {
    mimeType: "application/vnd.ms-powerpoint",
    allowedDeclared: ["application/vnd.ms-powerpoint"],
  },
  pptx: {
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    allowedDeclared: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  },
  jpg: {
    mimeType: "image/jpeg",
    allowedDeclared: ["image/jpeg", "image/jpg"],
  },
  png: {
    mimeType: "image/png",
    allowedDeclared: ["image/png"],
  },
};

export function validateDeliverableBuffer(
  buffer: Buffer,
  originalFilename: string,
  declaredMime?: string,
): ValidatedDeliverable {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, "INVALID_DELIVERABLE", "Uploaded deliverable file is empty");
  }

  if (buffer.length > env.attachmentMaxBytes) {
    const maxMb = Math.max(1, Math.floor(env.attachmentMaxBytes / (1024 * 1024)));
    throw new AppError(
      400,
      "DELIVERABLE_TOO_LARGE",
      `Each deliverable file must be ${maxMb} MB or smaller`,
    );
  }

  const rawExt = path
    .extname(originalFilename || "")
    .toLowerCase()
    .replace(/^\./, "");
  const normalizedExt = rawExt === "jpeg" ? "jpg" : rawExt;

  if (
    normalizedExt !== "pdf" &&
    normalizedExt !== "doc" &&
    normalizedExt !== "docx" &&
    normalizedExt !== "ppt" &&
    normalizedExt !== "pptx" &&
    normalizedExt !== "jpg" &&
    normalizedExt !== "png"
  ) {
    throw new AppError(
      400,
      "UNSUPPORTED_DELIVERABLE_TYPE",
      "Only PDF, DOC, DOCX, PPT, PPTX, JPG, JPEG, and PNG deliverables are allowed",
    );
  }

  const spec = DELIVERABLE_MIME_BY_EXT[normalizedExt];
  const normalizedDeclared = declaredMime?.toLowerCase().trim();
  if (normalizedDeclared && !spec.allowedDeclared.includes(normalizedDeclared)) {
    throw new AppError(
      400,
      "UNSUPPORTED_DELIVERABLE_TYPE",
      "Deliverable MIME type does not match its file extension",
    );
  }

  if (normalizedExt === "pdf") {
    if (!detectPdfType(buffer)) {
      throw new AppError(400, "UNSUPPORTED_DELIVERABLE_TYPE", "Invalid PDF deliverable signature");
    }
    return { ext: "pdf", mimeType: spec.mimeType };
  }

  if (normalizedExt === "jpg" || normalizedExt === "png") {
    const detected = detectImageType(buffer);
    if (!detected || detected.ext !== normalizedExt) {
      throw new AppError(
        400,
        "UNSUPPORTED_DELIVERABLE_TYPE",
        "Invalid image deliverable signature",
      );
    }
    return { ext: normalizedExt, mimeType: spec.mimeType };
  }

  if (normalizedExt === "doc" || normalizedExt === "ppt") {
    if (!isOle2CompoundContainer(buffer)) {
      throw new AppError(
        400,
        "UNSUPPORTED_DELIVERABLE_TYPE",
        `Invalid ${normalizedExt.toUpperCase()} document signature`,
      );
    }
    return { ext: normalizedExt, mimeType: spec.mimeType };
  }

  // DOCX / PPTX are OOXML ZIP containers containing [Content_Types].xml and word/ or ppt/
  if (!isZipContainer(buffer)) {
    throw new AppError(
      400,
      "UNSUPPORTED_DELIVERABLE_TYPE",
      `Invalid ${normalizedExt.toUpperCase()} container signature`,
    );
  }

  const latinContent = buffer.toString("latin1");
  const expectedPrefix = normalizedExt === "docx" ? "word/" : "ppt/";
  if (!latinContent.includes("[Content_Types].xml") || !latinContent.includes(expectedPrefix)) {
    throw new AppError(
      400,
      "UNSUPPORTED_DELIVERABLE_TYPE",
      `File does not contain valid ${normalizedExt.toUpperCase()} document structure`,
    );
  }

  return { ext: normalizedExt, mimeType: spec.mimeType };
}

export function validateMessageAttachmentBuffer(
  buffer: Buffer,
  originalFilename: string,
  declaredMime?: string,
): ValidatedMessageAttachment {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, "INVALID_ATTACHMENT", "Uploaded message file is empty");
  }

  if (buffer.length > env.attachmentMaxBytes) {
    const maxMb = Math.max(1, Math.floor(env.attachmentMaxBytes / (1024 * 1024)));
    throw new AppError(
      400,
      "ATTACHMENT_TOO_LARGE",
      `Each chat file must be ${maxMb} MB or smaller`,
    );
  }

  const detectedImage = detectImageType(buffer);
  const normalizedDeclared = declaredMime?.toLowerCase().trim();

  if (detectedImage) {
    if (
      normalizedDeclared &&
      normalizedDeclared !== detectedImage.mimeType &&
      !(normalizedDeclared === "image/jpg" && detectedImage.mimeType === "image/jpeg")
    ) {
      throw new AppError(
        400,
        "UNSUPPORTED_ATTACHMENT_TYPE",
        "Image content does not match declared file type",
      );
    }
    return {
      ext: detectedImage.ext,
      mimeType: detectedImage.mimeType,
      isImage: true,
    };
  }

  const rawExt = path
    .extname(originalFilename || "")
    .toLowerCase()
    .replace(/^\./, "");

  if (
    rawExt === "pdf" ||
    rawExt === "doc" ||
    rawExt === "docx" ||
    rawExt === "ppt" ||
    rawExt === "pptx"
  ) {
    const validatedDoc = validateDeliverableBuffer(buffer, originalFilename, declaredMime);
    return {
      ext: validatedDoc.ext,
      mimeType: validatedDoc.mimeType,
      isImage: false,
    };
  }

  if (detectPdfType(buffer)) {
    return {
      ext: "pdf",
      mimeType: "application/pdf",
      isImage: false,
    };
  }

  throw new AppError(
    400,
    "UNSUPPORTED_ATTACHMENT_TYPE",
    "Only JPEG, PNG, WebP images and PDF, DOC, DOCX, PPT, PPTX documents are allowed in chat",
  );
}
