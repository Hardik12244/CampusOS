import { env } from "../../config/env.js";
import { DevEmailAdapter } from "./devEmail.adapter.js";
import type { EmailAdapter, EmailDeliveryResult } from "./email.types.js";
import { ResendEmailAdapter } from "./resendEmail.adapter.js";

function createEmailAdapter(): EmailAdapter {
  if (env.emailProvider === "resend") {
    if (!env.resendApiKey) {
      throw new Error("RESEND_API_KEY is missing for resend email provider");
    }
    return new ResendEmailAdapter(env.resendApiKey, env.emailFrom);
  }
  return new DevEmailAdapter();
}

const emailAdapter = createEmailAdapter();

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  token: string;
}): Promise<EmailDeliveryResult> {
  const verifyUrl = `${env.appUrl}/verify-email?token=${encodeURIComponent(params.token)}`;
  const safeName = escapeHtml(params.fullName);
  const safeUrl = escapeHtml(verifyUrl);

  return emailAdapter.send({
    to: params.to,
    subject: "Verify your email for CampusOS",
    text: `Hi ${params.fullName},\n\nVerify your CampusOS email address using the link below (expires in ${env.emailVerificationTtlHours} hours):\n${verifyUrl}\n\nIf you did not create a CampusOS account, you can ignore this email.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #171717; max-width: 520px; margin: 0 auto; padding: 24px;">
        <h2 style="font-size: 20px; margin-bottom: 12px;">Verify your CampusOS email</h2>
        <p style="line-height: 1.6; color: #404040;">Hi ${safeName},</p>
        <p style="line-height: 1.6; color: #404040;">Confirm your email address to activate verification on your CampusOS account. This link expires in ${env.emailVerificationTtlHours} hours.</p>
        <p style="margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 999px; font-weight: 600;">Verify email</a>
        </p>
        <p style="font-size: 13px; color: #737373; word-break: break-all;">Or copy this link: ${safeUrl}</p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  token: string;
}): Promise<EmailDeliveryResult> {
  const resetUrl = `${env.appUrl}/reset-password?token=${encodeURIComponent(params.token)}`;
  const safeName = escapeHtml(params.fullName);
  const safeUrl = escapeHtml(resetUrl);

  return emailAdapter.send({
    to: params.to,
    subject: "Reset your CampusOS password",
    text: `Hi ${params.fullName},\n\nReset your CampusOS password using the link below (expires in ${env.passwordResetTtlMinutes} minutes):\n${resetUrl}\n\nIf you did not request a password reset, you can safely ignore this email.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #171717; max-width: 520px; margin: 0 auto; padding: 24px;">
        <h2 style="font-size: 20px; margin-bottom: 12px;">Reset your password</h2>
        <p style="line-height: 1.6; color: #404040;">Hi ${safeName},</p>
        <p style="line-height: 1.6; color: #404040;">Use the button below to choose a new password. This link expires in ${env.passwordResetTtlMinutes} minutes.</p>
        <p style="margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 999px; font-weight: 600;">Reset password</a>
        </p>
        <p style="font-size: 13px; color: #737373; word-break: break-all;">Or copy this link: ${safeUrl}</p>
      </div>
    `,
  });
}
