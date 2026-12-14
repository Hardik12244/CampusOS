import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env.js";
import { requireAuth, requireVerifiedEmail } from "../../middleware/auth.js";
import {
  blockUserController,
  checkUsernameController,
  deleteAvatarController,
  deleteUpiQrController,
  getProfileController,
  listBlockedUsersController,
  unblockUserController,
  updateMeProfileController,
  uploadAvatarController,
  uploadUpiQrController,
} from "./profiles.controller.js";

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.avatarMaxBytes,
    files: 1,
  },
});

export const profilesRouter: Router = Router();

profilesRouter.get("/me/blocked", requireAuth, requireVerifiedEmail, listBlockedUsersController);
profilesRouter.get("/check-username/:username", requireAuth, checkUsernameController);
profilesRouter.patch("/me", requireAuth, updateMeProfileController);
profilesRouter.post(
  "/me/avatar",
  requireAuth,
  avatarUpload.single("avatar"),
  uploadAvatarController,
);
profilesRouter.delete("/me/avatar", requireAuth, deleteAvatarController);
profilesRouter.post("/me/upi-qr", requireAuth, avatarUpload.single("upiQr"), uploadUpiQrController);
profilesRouter.delete("/me/upi-qr", requireAuth, deleteUpiQrController);
profilesRouter.post("/:username/block", requireAuth, requireVerifiedEmail, blockUserController);
profilesRouter.delete("/:username/block", requireAuth, requireVerifiedEmail, unblockUserController);
profilesRouter.get("/:username", requireAuth, getProfileController);
