import { z } from "zod";

export const RESERVED_USERNAMES = new Set([
  "admin",
  "api",
  "auth",
  "colleges",
  "forgot-password",
  "health",
  "login",
  "logout",
  "me",
  "onboarding",
  "profile",
  "profiles",
  "reset-password",
  "settings",
  "signup",
  "verify-email",
]);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long")
  .max(128, "Password must be at most 128 characters long")
  .refine((value) => /[a-zA-Z]/.test(value) && /\d/.test(value), {
    message: "Password must include at least one letter and one number",
  });

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(30, "Username must be at most 30 characters")
  .regex(
    /^[a-z0-9][a-z0-9_-]{2,29}$/,
    "Username may contain lowercase letters, numbers, underscores, and hyphens",
  )
  .refine((value) => !RESERVED_USERNAMES.has(value), {
    message: "This username is reserved",
  });

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(80, "Full name must be at most 80 characters"),
    email: z.string().trim().toLowerCase().email("Please enter a valid email address").max(255),
    password: passwordSchema,
    collegeId: z.string().trim().min(1, "Please select your college"),
    username: usernameSchema.optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
    password: z.string().min(1, "Password is required").max(128),
  })
  .strict();

export const verifyEmailSchema = z
  .object({
    token: z.string().trim().min(10, "Invalid verification token"),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(10, "Invalid password reset token"),
    newPassword: passwordSchema,
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required").max(128),
    newPassword: passwordSchema,
  })
  .strict();
