import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.schemas.js";
import {
  changePassword,
  loginStudent,
  logoutAllSessions,
  logoutSession,
  registerStudent,
  requestPasswordReset,
  resendVerificationEmail,
  resetPasswordWithToken,
  sanitizeAuthPayload,
  verifyEmailToken,
} from "./auth.service.js";

function setSessionCookie(res: Response, sessionToken: string, expiresAt: Date): void {
  res.cookie(env.sessionCookieName, sessionToken, {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: env.cookieSameSite,
    expires: expiresAt,
    path: "/",
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(env.sessionCookieName, {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: env.cookieSameSite,
    path: "/",
  });
}

function extractSessionMeta(req: Request) {
  return {
    userAgent: req.get("user-agent"),
    ipAddress: req.ip,
  };
}

export async function registerController(req: Request, res: Response): Promise<void> {
  const input = registerSchema.parse(req.body);
  const result = await registerStudent(input, extractSessionMeta(req));

  setSessionCookie(res, result.sessionToken, result.sessionExpiresAt);

  res.status(201).json({
    ...result.auth,
    emailDelivery: result.emailDelivery,
  });
}

export async function loginController(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  const result = await loginStudent(input, extractSessionMeta(req));

  setSessionCookie(res, result.sessionToken, result.sessionExpiresAt);

  res.status(200).json(result.auth);
}

export async function logoutController(req: Request, res: Response): Promise<void> {
  if (req.auth) {
    await logoutSession(req.auth.sessionId);
  }
  clearSessionCookie(res);
  res.status(200).json({ message: "Logged out successfully" });
}

export async function logoutAllController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  await logoutAllSessions(req.auth.user.id);
  clearSessionCookie(res);
  res.status(200).json({ message: "Logged out from all devices" });
}

export function meController(req: Request, res: Response): void {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }
  res.status(200).json(sanitizeAuthPayload(req.auth));
}

export async function verifyEmailController(req: Request, res: Response): Promise<void> {
  const input = verifyEmailSchema.parse(req.body);
  const result = await verifyEmailToken(input.token);

  res.status(200).json({
    message: "Email verified successfully",
    emailVerifiedAt: result.emailVerifiedAt,
    collegeVerified: result.collegeVerifiedCount > 0,
  });
}

export async function resendVerificationController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const delivery = await resendVerificationEmail(req.auth.user.id);

  res.status(200).json({
    message: delivery.delivered
      ? "Verification email sent"
      : "Verification link generated in development mode (no external email provider configured)",
    emailDelivery: delivery,
  });
}

export async function forgotPasswordController(req: Request, res: Response): Promise<void> {
  const input = forgotPasswordSchema.parse(req.body);
  await requestPasswordReset(input.email);

  // Generic message regardless of whether the email exists to prevent enumeration.
  res.status(200).json({
    message: "If an account with that email exists, a password reset link has been sent.",
  });
}

export async function resetPasswordController(req: Request, res: Response): Promise<void> {
  const input = resetPasswordSchema.parse(req.body);
  await resetPasswordWithToken(input);
  clearSessionCookie(res);

  res.status(200).json({
    message: "Password reset successfully. Please log in with your new password.",
  });
}

export async function changePasswordController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication is required");
  }

  const input = changePasswordSchema.parse(req.body);
  await changePassword({
    userId: req.auth.user.id,
    currentSessionId: req.auth.sessionId,
    currentPassword: input.currentPassword,
    newPassword: input.newPassword,
  });

  res.status(200).json({
    message: "Password updated successfully. Other active sessions have been signed out.",
  });
}
