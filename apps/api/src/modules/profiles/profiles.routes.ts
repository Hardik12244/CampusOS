import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env.js";
import { requireAuth } from "../../middleware/auth.js";
import {
  checkUsernameController,
  deleteAvatarController,
  getProfileController,
  updateMeProfileController,
  uploadAvatarController,
} from "./profiles.controller.js";

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.avatarMaxBytes,
    files: 1,
  },
});

export const profilesRouter: Router = Router();

profilesRouter.get("/check-username/:username", requireAuth, checkUsernameController);
profilesRouter.patch("/me", requireAuth, updateMeProfileController);
profilesRouter.post(
  "/me/avatar",
  requireAuth,
  avatarUpload.single("avatar"),
  uploadAvatarController,
);
profilesRouter.delete("/me/avatar", requireAuth, deleteAvatarController);
profilesRouter.get("/:username", requireAuth, getProfileController);
