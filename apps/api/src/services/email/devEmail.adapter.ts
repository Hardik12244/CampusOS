import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";
import type { EmailAdapter, EmailDeliveryResult, EmailPayload } from "./email.types.js";

export interface DevEmailRecord extends EmailPayload {
  capturedAt: string;
}

const capturedDevEmails: DevEmailRecord[] = [];
const MAX_CAPTURED_EMAILS = 50;

export function getCapturedDevEmails(): readonly DevEmailRecord[] {
  return capturedDevEmails;
}

export function clearCapturedDevEmails(): void {
  capturedDevEmails.length = 0;
}

/**
 * Development-only email adapter.
 * Prints OTP / reset instructions cleanly to backend development terminal logs
 * without exposing OTPs in API responses, browser logs, or production builds.
 */
export class DevEmailAdapter implements EmailAdapter {
  send(payload: EmailPayload): Promise<EmailDeliveryResult> {
    if (env.nodeEnv === "production") {
      throw new Error("DevEmailAdapter cannot run in production mode");
    }

    if (env.nodeEnv === "test") {
      capturedDevEmails.unshift({
        ...payload,
        capturedAt: new Date().toISOString(),
      });
      if (capturedDevEmails.length > MAX_CAPTURED_EMAILS) {
        capturedDevEmails.length = MAX_CAPTURED_EMAILS;
      }
    }

    if (env.nodeEnv === "development") {
      if (payload.devLogLine) {
        console.info(payload.devLogLine);
      } else {
        logger.info("Email captured by development adapter (no external provider configured)", {
          to: payload.to,
          subject: payload.subject,
          text: payload.text,
        });
      }
    }

    return Promise.resolve({
      delivered: false,
      provider: "development",
    });
  }
}
