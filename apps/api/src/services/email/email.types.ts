export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: "development" | "resend";
  messageId?: string;
}

export interface EmailAdapter {
  send(payload: EmailPayload): Promise<EmailDeliveryResult>;
}
