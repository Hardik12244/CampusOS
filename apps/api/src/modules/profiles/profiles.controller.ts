import type { Request, Response } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import { usernameSchema } from "../auth/auth.schemas.js";
import { updateProfileSchema } from "./profiles.schemas.js";
import {
  checkUsernameAvailability,
  getPublicProfileByUsername,
  removeOwnAvatar,
  updateOwnAvatar,
  updateOwnProfile,
} from "./profiles.service.js";

export async function getProfileController(req: Request, res: Response): Promise<void> {
  const username = typeof req.params.username === "string" ? req.params.username : "";
  if (!username) {
    throw new AppError(400, "INVALID_USERNAME", "Username is required");
  }
  const profile = await getPublicProfileByUsername(username);
  res.status(200).json({ profile });
}

export async function checkUsernameController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const parsed = usernameSchema.safeParse(req.params.username);
  if (!parsed.success) {
    res.status(200).json({
      available: false,
      reason: parsed.error.issues[0]?.message ?? "Invalid username",
    });
    return;
  }

  const result = await checkUsernameAvailability({
    username: parsed.data,
    currentUserId: req.auth.user.id,
  });

  res.status(200).json(result);
}

export async function updateMeProfileController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const input = updateProfileSchema.parse(req.body);
  const profile = await updateOwnProfile(req.auth.user.id, input);

  res.status(200).json({ profile });
}

export async function uploadAvatarController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  if (!req.file) {
    throw new AppError(400, "AVATAR_FILE_REQUIRED", "Please select an image file to upload");
  }

  const profile = await updateOwnAvatar({
    userId: req.auth.user.id,
    buffer: req.file.buffer,
    declaredMimeType: req.file.mimetype,
  });

  res.status(200).json({ profile });
}

export async function deleteAvatarController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const profile = await removeOwnAvatar(req.auth.user.id);
  res.status(200).json({ profile });
}
