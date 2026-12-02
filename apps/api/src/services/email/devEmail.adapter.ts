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
 * Local development email adapter.
 * Records outgoing messages locally and logs actionable links without claiming
 * external delivery when no transactional email provider is configured.
 */
export class DevEmailAdapter implements EmailAdapter {
  send(payload: EmailPayload): Promise<EmailDeliveryResult> {
    capturedDevEmails.unshift({
      ...payload,
      capturedAt: new Date().toISOString(),
    });
    if (capturedDevEmails.length > MAX_CAPTURED_EMAILS) {
      capturedDevEmails.length = MAX_CAPTURED_EMAILS;
    }

    logger.info("Email captured by development adapter (no external provider configured)", {
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
    });

    return Promise.resolve({
      delivered: false,
      provider: "development",
    });
  }
}
