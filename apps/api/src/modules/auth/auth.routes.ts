import { Router } from "express";
import { authenticate, requireAuth } from "../../middleware/auth.js";
import {
  authRateLimiter,
  emailRateLimiter,
  passwordResetRateLimiter,
} from "../../middleware/rateLimit.js";
import {
  changePasswordController,
  forgotPasswordController,
  googleAuthCallbackController,
  googleAuthStartController,
  loginController,
  logoutAllController,
  logoutController,
  meController,
  registerController,
  resendVerificationController,
  resetPasswordController,
  verifyEmailController,
} from "./auth.controller.js";

export const authRouter: Router = Router();

authRouter.post("/register", authRateLimiter, registerController);
authRouter.post("/login", authRateLimiter, loginController);
authRouter.get("/google", authRateLimiter, googleAuthStartController);
authRouter.get("/google/callback", authRateLimiter, googleAuthCallbackController);
authRouter.post("/logout", authenticate, logoutController);
authRouter.post("/logout-all", authenticate, requireAuth, logoutAllController);
authRouter.get("/me", authenticate, requireAuth, meController);
authRouter.post("/verify-email", authRateLimiter, verifyEmailController);
authRouter.post("/resend-verification", emailRateLimiter, resendVerificationController);
authRouter.post("/forgot-password", passwordResetRateLimiter, forgotPasswordController);
authRouter.post("/reset-password", passwordResetRateLimiter, resetPasswordController);
authRouter.post("/change-password", authenticate, requireAuth, changePasswordController);
