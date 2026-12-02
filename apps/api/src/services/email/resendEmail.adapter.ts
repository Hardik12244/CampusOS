import { AppError } from "../../middleware/errorHandler.js";
import type { EmailAdapter, EmailDeliveryResult, EmailPayload } from "./email.types.js";

interface ResendResponse {
  id?: string;
  message?: string;
}

export class ResendEmailAdapter implements EmailAdapter {
  private readonly apiKey: string;
  private readonly fromAddress: string;

  constructor(apiKey: string, fromAddress: string) {
    this.apiKey = apiKey;
    this.fromAddress = fromAddress;
  }

  async send(payload: EmailPayload): Promise<EmailDeliveryResult> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.fromAddress,
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new AppError(502, "EMAIL_DELIVERY_FAILED", `Email provider error: ${errorText}`);
    }

    const data = (await response.json()) as ResendResponse;
    return {
      delivered: true,
      provider: "resend",
      ...(data.id ? { messageId: data.id } : {}),
    };
  }
}
