import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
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
  resendVerificationOtp,
  resetPasswordWithToken,
  sanitizeAuthPayload,
  verifyEmailOtp,
} from "./auth.service.js";
import {
  OAUTH_STATE_COOKIE_NAME,
  authenticateWithGoogleProfile,
  createGoogleAuthorizationFlow,
  exchangeGoogleCodeAndVerifyIdToken,
  normalizeOAuthMode,
  parseAndVerifyOAuthStateCookie,
  peekOAuthStateContext,
  sanitizeRedirectPath,
} from "./googleOAuth.service.js";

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
  const result = await registerStudent({
    email: input.email,
    password: input.password,
  });

  res.status(201).json({
    message: result.emailDelivery.delivered
      ? "Account created. Enter the 6-digit verification code sent to your email."
      : "Account created. Enter the 6-digit verification code logged in the development server terminal.",
    email: result.email,
    collegeAssigned: result.collegeAssigned,
    collegeName: result.collegeName,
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
  const result = await verifyEmailOtp(input);

  res.status(200).json({
    message: "Email verified successfully. You can now log in.",
    emailVerifiedAt: result.emailVerifiedAt,
    collegeVerified: result.collegeVerifiedCount > 0,
  });
}

export async function resendVerificationController(req: Request, res: Response): Promise<void> {
  const input = resendVerificationSchema.parse(req.body);
  const result = await resendVerificationOtp(input.email);

  res.status(200).json({
    message: result.emailDelivery.delivered
      ? "A new 6-digit verification code has been sent to your email."
      : "A new verification code was generated (check the development server terminal if an unverified account exists).",
    emailDelivery: result.emailDelivery,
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

function buildFrontendOAuthErrorRedirect(params: {
  mode: "login" | "signup";
  errorKey: string;
  nextPath?: string | null;
}): string {
  const basePath = params.mode === "signup" ? "/signup" : "/login";
  const url = new URL(`${env.appUrl.replace(/\/$/, "")}${basePath}`);
  url.searchParams.set("oauth_error", params.errorKey);
  if (params.nextPath) {
    url.searchParams.set("next", params.nextPath);
  }
  return url.toString();
}

function clearOAuthStateCookie(res: Response): void {
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax",
    path: "/api/auth/google",
  });
}

function mapOAuthAppErrorCode(code: string): string {
  switch (code) {
    case "GOOGLE_OAUTH_NOT_CONFIGURED":
      return "not_configured";
    case "INVALID_OAUTH_STATE":
      return "invalid_state";
    case "GOOGLE_EMAIL_UNVERIFIED":
      return "email_unverified";
    case "GOOGLE_ACCOUNT_CONFLICT":
    case "GOOGLE_ACCOUNT_ALREADY_LINKED":
      return "account_conflict";
    case "ACCOUNT_INACTIVE":
      return "account_inactive";
    default:
      return "failed";
  }
}

export function googleAuthStartController(req: Request, res: Response): void {
  const mode = normalizeOAuthMode(typeof req.query.mode === "string" ? req.query.mode : null);
  const nextPath = sanitizeRedirectPath(typeof req.query.next === "string" ? req.query.next : null);

  try {
    const flow = createGoogleAuthorizationFlow({ mode, nextPath });

    res.cookie(OAUTH_STATE_COOKIE_NAME, flow.stateCookieValue, {
      httpOnly: true,
      secure: env.nodeEnv === "production",
      sameSite: "lax",
      expires: flow.expiresAt,
      path: "/api/auth/google",
    });

    res.redirect(302, flow.authorizationUrl);
  } catch (error) {
    const errorKey = error instanceof AppError ? mapOAuthAppErrorCode(error.code) : "failed";
    res.redirect(
      302,
      buildFrontendOAuthErrorRedirect({
        mode,
        errorKey,
        nextPath,
      }),
    );
  }
}

export async function googleAuthCallbackController(req: Request, res: Response): Promise<void> {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const rawStateCookie = cookies?.[OAUTH_STATE_COOKIE_NAME];
  const fallbackContext = peekOAuthStateContext(rawStateCookie);

  clearOAuthStateCookie(res);

  const googleError = typeof req.query.error === "string" ? req.query.error : null;
  if (googleError) {
    const errorKey = googleError === "access_denied" ? "cancelled" : "failed";
    res.redirect(
      302,
      buildFrontendOAuthErrorRedirect({
        mode: fallbackContext.mode,
        errorKey,
        nextPath: fallbackContext.nextPath,
      }),
    );
    return;
  }

  try {
    const verifiedState = parseAndVerifyOAuthStateCookie(rawStateCookie, req.query.state);
    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";

    if (!code) {
      res.redirect(
        302,
        buildFrontendOAuthErrorRedirect({
          mode: verifiedState.mode,
          errorKey: "failed",
          nextPath: verifiedState.nextPath,
        }),
      );
      return;
    }

    const googleProfile = await exchangeGoogleCodeAndVerifyIdToken({
      code,
      codeVerifier: verifiedState.codeVerifier,
      expectedNonce: verifiedState.nonce,
    });

    const result = await authenticateWithGoogleProfile(
      googleProfile,
      extractSessionMeta(req),
      verifiedState.nextPath,
    );

    setSessionCookie(res, result.sessionToken, result.sessionExpiresAt);

    const destination = new URL(`${env.appUrl.replace(/\/$/, "")}${result.redirectPath}`);
    res.redirect(302, destination.toString());
  } catch (error) {
    const errorKey = error instanceof AppError ? mapOAuthAppErrorCode(error.code) : "failed";
    res.redirect(
      302,
      buildFrontendOAuthErrorRedirect({
        mode: fallbackContext.mode,
        errorKey,
        nextPath: fallbackContext.nextPath,
      }),
    );
  }
}
