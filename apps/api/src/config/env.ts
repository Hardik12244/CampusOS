import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

function loadLocalEnv(): void {
  if (process.env.NODE_ENV === "production" || process.env.NODE_ENV === "test") {
    return;
  }

  const candidatePaths = [
    path.resolve(import.meta.dirname, "../../../../.env"),
    path.resolve(process.cwd(), ".env"),
  ];

  for (const envPath of candidatePaths) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, quiet: true });
      break;
    }
  }
}

loadLocalEnv();

const originsSchema = z
  .string()
  .min(1, "WEB_URL is required")
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url()).min(1, "WEB_URL must contain at least one valid URL"));

const optionalString = z.string().trim().optional();
const optionalUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.url().optional(),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    WEB_URL: originsSchema,
    APP_URL: z.url().optional(),
    API_PUBLIC_URL: z.url().default("http://localhost:4000"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

    SESSION_COOKIE_NAME: z.string().min(1).default("campusos_session"),
    COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
    OTP_TTL_MINUTES: z.coerce.number().int().min(1).max(30).default(10),
    OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(300).default(60),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(180).default(30),
    DEFAULT_PILOT_COLLEGE_SLUG: z.string().trim().toLowerCase().default("bpit"),

    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    GOOGLE_CALLBACK_URL: optionalUrl,
    OAUTH_STATE_SECRET: optionalString,

    EMAIL_PROVIDER: z.enum(["development", "resend"]).default("development"),
    EMAIL_FROM: z.string().min(1).default("CampusOS <onboarding@campusos.local>"),
    RESEND_API_KEY: optionalString,

    STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
    ALLOW_LOCAL_STORAGE_IN_PROD: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
    AVATAR_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(10 * 1024 * 1024)
      .default(2 * 1024 * 1024),
    ATTACHMENT_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(20 * 1024 * 1024)
      .default(5 * 1024 * 1024),
    ATTACHMENT_MAX_COUNT: z.coerce.number().int().min(1).max(10).default(5),
    S3_ENDPOINT: optionalString,
    S3_REGION: optionalString,
    S3_BUCKET: optionalString,
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,
    S3_PUBLIC_BASE_URL: optionalString,

    // Payment mode & Cashfree Sandbox (live mode permanently blocked until compliance/approval)
    PAYMENT_MODE: z.enum(["mock", "sandbox", "live"]).optional(),
    CASHFREE_ENV: z.literal("sandbox").default("sandbox"),
    CASHFREE_SANDBOX_BASE_URL: z
      .literal("https://sandbox.cashfree.com/pg")
      .default("https://sandbox.cashfree.com/pg"),
    CASHFREE_API_VERSION: z.string().trim().min(1).default("2025-01-01"),
    CASHFREE_CLIENT_ID: optionalString,
    CASHFREE_CLIENT_SECRET: optionalString,
    CASHFREE_WEBHOOK_SECRET: optionalString,
    CASHFREE_PLATFORM_FEE_BPS: z.coerce.number().int().min(0).max(3000).default(500),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && data.EMAIL_PROVIDER !== "resend") {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_PROVIDER"],
        message: "Production mode requires EMAIL_PROVIDER=resend with a configured RESEND_API_KEY",
      });
    }

    if (data.EMAIL_PROVIDER === "resend" && !data.RESEND_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "RESEND_API_KEY is required when EMAIL_PROVIDER=resend",
      });
    }

    if (data.STORAGE_PROVIDER === "s3") {
      const requiredS3Fields = [
        "S3_REGION",
        "S3_BUCKET",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
        "S3_PUBLIC_BASE_URL",
      ] as const;
      for (const field of requiredS3Fields) {
        if (!data[field]) {
          ctx.addIssue({
            code: "custom",
            path: [field],
            message: `${field} is required when STORAGE_PROVIDER=s3`,
          });
        }
      }
    }

    if (
      (data.GOOGLE_CLIENT_ID && !data.GOOGLE_CLIENT_SECRET) ||
      (!data.GOOGLE_CLIENT_ID && data.GOOGLE_CLIENT_SECRET)
    ) {
      ctx.addIssue({
        code: "custom",
        path: [data.GOOGLE_CLIENT_ID ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID"],
        message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be provided together",
      });
    }

    if (data.PAYMENT_MODE === "live") {
      ctx.addIssue({
        code: "custom",
        path: ["PAYMENT_MODE"],
        message:
          "PAYMENT_MODE=live is blocked until CampusOS completes Cashfree marketplace onboarding and compliance approval",
      });
    }

    if (data.NODE_ENV === "production" && data.PAYMENT_MODE === "mock") {
      ctx.addIssue({
        code: "custom",
        path: ["PAYMENT_MODE"],
        message: "Demo/mock payment mode (PAYMENT_MODE=mock) cannot be enabled in production",
      });
    }

    if (
      (data.CASHFREE_CLIENT_ID && !data.CASHFREE_CLIENT_SECRET) ||
      (!data.CASHFREE_CLIENT_ID && data.CASHFREE_CLIENT_SECRET)
    ) {
      ctx.addIssue({
        code: "custom",
        path: [data.CASHFREE_CLIENT_ID ? "CASHFREE_CLIENT_SECRET" : "CASHFREE_CLIENT_ID"],
        message: "CASHFREE_CLIENT_ID and CASHFREE_CLIENT_SECRET must both be provided together",
      });
    }

    if (
      data.NODE_ENV === "production" &&
      data.STORAGE_PROVIDER === "local" &&
      !data.ALLOW_LOCAL_STORAGE_IN_PROD
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["STORAGE_PROVIDER"],
        message:
          "Local filesystem storage cannot be used in production; configure STORAGE_PROVIDER=s3",
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid backend environment configuration:\n${details}`);
}

const primaryWebOrigin = parsed.data.WEB_URL[0] ?? "http://localhost:3000";
const resolvedPaymentMode: "mock" | "sandbox" =
  parsed.data.PAYMENT_MODE === "sandbox"
    ? "sandbox"
    : parsed.data.PAYMENT_MODE === "mock"
      ? "mock"
      : parsed.data.NODE_ENV === "production"
        ? "sandbox"
        : "mock";

export const env = {
  nodeEnv: parsed.data.NODE_ENV,
  paymentMode: resolvedPaymentMode,
  port: parsed.data.PORT,
  logLevel: parsed.data.LOG_LEVEL,
  allowedOrigins: parsed.data.WEB_URL,
  appUrl: parsed.data.APP_URL ?? primaryWebOrigin,
  apiPublicUrl: parsed.data.API_PUBLIC_URL.replace(/\/$/, ""),
  databaseUrl: parsed.data.DATABASE_URL,
  sessionCookieName: parsed.data.SESSION_COOKIE_NAME,
  cookieSameSite: parsed.data.COOKIE_SAME_SITE,
  sessionTtlDays: parsed.data.SESSION_TTL_DAYS,
  otpTtlMinutes: parsed.data.OTP_TTL_MINUTES,
  otpResendCooldownSeconds: parsed.data.OTP_RESEND_COOLDOWN_SECONDS,
  otpMaxAttempts: parsed.data.OTP_MAX_ATTEMPTS,
  passwordResetTtlMinutes: parsed.data.PASSWORD_RESET_TTL_MINUTES,
  defaultPilotCollegeSlug: parsed.data.DEFAULT_PILOT_COLLEGE_SLUG,
  google: {
    clientId: parsed.data.GOOGLE_CLIENT_ID || undefined,
    clientSecret: parsed.data.GOOGLE_CLIENT_SECRET || undefined,
    callbackUrl:
      parsed.data.GOOGLE_CALLBACK_URL ??
      `${parsed.data.API_PUBLIC_URL.replace(/\/$/, "")}/api/auth/google/callback`,
    stateSecret: parsed.data.OAUTH_STATE_SECRET || undefined,
    enabled: Boolean(parsed.data.GOOGLE_CLIENT_ID && parsed.data.GOOGLE_CLIENT_SECRET),
  },
  emailProvider: parsed.data.EMAIL_PROVIDER,
  emailFrom: parsed.data.EMAIL_FROM,
  resendApiKey: parsed.data.RESEND_API_KEY,
  storageProvider: parsed.data.STORAGE_PROVIDER,
  avatarMaxBytes: parsed.data.AVATAR_MAX_BYTES,
  attachmentMaxBytes: parsed.data.ATTACHMENT_MAX_BYTES,
  attachmentMaxCount: parsed.data.ATTACHMENT_MAX_COUNT,
  s3: {
    endpoint: parsed.data.S3_ENDPOINT,
    region: parsed.data.S3_REGION ?? "",
    bucket: parsed.data.S3_BUCKET ?? "",
    accessKeyId: parsed.data.S3_ACCESS_KEY_ID ?? "",
    secretAccessKey: parsed.data.S3_SECRET_ACCESS_KEY ?? "",
    publicBaseUrl: (parsed.data.S3_PUBLIC_BASE_URL ?? "").replace(/\/$/, ""),
  },
  cashfree: {
    environment: "sandbox" as const,
    baseUrl: parsed.data.CASHFREE_SANDBOX_BASE_URL,
    apiVersion: parsed.data.CASHFREE_API_VERSION,
    clientId: parsed.data.CASHFREE_CLIENT_ID || undefined,
    clientSecret: parsed.data.CASHFREE_CLIENT_SECRET || undefined,
    webhookSecret:
      parsed.data.CASHFREE_WEBHOOK_SECRET || parsed.data.CASHFREE_CLIENT_SECRET || undefined,
    platformFeeBps: parsed.data.CASHFREE_PLATFORM_FEE_BPS,
    enabled: Boolean(parsed.data.CASHFREE_CLIENT_ID && parsed.data.CASHFREE_CLIENT_SECRET),
  },
} as const;
