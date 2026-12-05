export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Development-only console line; never transmitted to production providers or API responses. */
  devLogLine?: string;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: "development" | "resend";
  messageId?: string;
}

export interface EmailAdapter {
  send(payload: EmailPayload): Promise<EmailDeliveryResult>;
}
