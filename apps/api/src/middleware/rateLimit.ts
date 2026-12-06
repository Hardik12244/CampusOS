import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";

const isTest = env.nodeEnv === "test";

function createLimiter(options: { windowMs: number; max: number; message: string }) {
  return rateLimit({
    windowMs: options.windowMs,
    max: isTest ? 500 : options.max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: options.message,
        },
      });
    },
  });
}

export const authRateLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many authentication attempts. Please wait a few minutes and try again.",
});

export const emailRateLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: "Too many email verification requests. Please try again later.",
});

export const passwordResetRateLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: "Too many password reset requests. Please try again later.",
});

export const messagingSendRateLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 45,
  message: "You are sending messages too quickly. Please pause a moment.",
});

export const conversationCreateRateLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: "Too many conversation requests. Please wait a few minutes.",
});
