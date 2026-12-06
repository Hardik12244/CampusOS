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

export async function sendVerificationOtpEmail(params: {
  to: string;
  otp: string;
}): Promise<EmailDeliveryResult> {
  const safeOtp = escapeHtml(params.otp);
  const ttl = env.otpTtlMinutes;

  return emailAdapter.send({
    to: params.to,
    subject: `${params.otp} is your CampusOS verification code`,
    devLogLine: `[DEV OTP] Email: ${params.to} | OTP: ${params.otp} | Expires in: ${ttl} minutes`,
    text: `Your CampusOS verification code is: ${params.otp}\n\nThis code expires in ${ttl} minutes.\n\nIf you did not create a CampusOS account, you can ignore this email.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #171717; max-width: 520px; margin: 0 auto; padding: 24px;">
        <h2 style="font-size: 20px; margin-bottom: 12px;">Verify your CampusOS email</h2>
        <p style="line-height: 1.6; color: #404040;">Enter the 6-digit verification code below to activate your CampusOS account. This code expires in ${ttl} minutes.</p>
        <div style="margin: 24px 0; padding: 16px 24px; background: #FAFAF8; border: 1px solid #E7E5E0; border-radius: 16px; text-align: center; font-size: 32px; font-weight: 700; letter-spacing: 0.28em; color: #171717;">
          ${safeOtp}
        </div>
        <p style="font-size: 13px; color: #737373;">If you did not request this code, you can safely ignore this email.</p>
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
    devLogLine: `[DEV RESET] Email: ${params.to} | Link: ${resetUrl} | Expires in: ${env.passwordResetTtlMinutes} minutes`,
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

function buildAbsoluteAppUrl(actionPath: string): string {
  const normalizedPath = actionPath.startsWith("/") ? actionPath : `/${actionPath}`;
  return `${env.appUrl}${normalizedPath}`;
}

export async function sendActivityAlertEmail(params: {
  to: string;
  subject: string;
  heading: string;
  body: string;
  ctaLabel: string;
  actionPath: string;
}): Promise<EmailDeliveryResult> {
  const actionUrl = buildAbsoluteAppUrl(params.actionPath);
  const safeHeading = escapeHtml(params.heading);
  const safeBody = escapeHtml(params.body);
  const safeCta = escapeHtml(params.ctaLabel);
  const safeUrl = escapeHtml(actionUrl);

  return emailAdapter.send({
    to: params.to,
    subject: params.subject,
    devLogLine: `[DEV ALERT EMAIL] To: ${params.to} | Subject: ${params.subject} | Link: ${actionUrl}`,
    text: `${params.heading}\n\n${params.body}\n\n${params.ctaLabel}: ${actionUrl}\n\nYou received this alert from CampusOS.`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #171717; max-width: 520px; margin: 0 auto; padding: 24px;">
        <h2 style="font-size: 20px; margin-bottom: 12px;">${safeHeading}</h2>
        <p style="line-height: 1.6; color: #404040;">${safeBody}</p>
        <p style="margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; background: #171717; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 999px; font-weight: 600;">${safeCta}</a>
        </p>
        <p style="font-size: 13px; color: #737373;">You received this CampusOS notification for your account.</p>
      </div>
    `,
  });
}

export async function sendUnreadMessageEmail(params: {
  to: string;
  senderName: string;
  conversationTitle: string;
  messagePreview: string;
  conversationId: string;
}): Promise<EmailDeliveryResult> {
  return sendActivityAlertEmail({
    to: params.to,
    subject: `New message from ${params.senderName} on CampusOS`,
    heading: `${params.senderName} sent you a message`,
    body: `${params.conversationTitle}: "${params.messagePreview}"`,
    ctaLabel: "Reply in CampusOS",
    actionPath: `/messages?conversationId=${encodeURIComponent(params.conversationId)}`,
  });
}
