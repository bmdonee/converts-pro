import {env} from '../config/env.js';

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
}

export async function sendTransactionalEmail(params: SendEmailParams): Promise<{
  sentViaResend: boolean;
}> {
  const apiKey = env.RESEND_API_KEY.trim();

  if (!apiKey) {
    console.log(
      JSON.stringify({
        msg: '[DEV EMAIL FALLBACK - Set RESEND_API_KEY to send live emails]',
        to: params.to,
        subject: params.subject,
        timestamp: new Date().toISOString(),
      }),
    );
    return {sentViaResend: false};
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[Resend Email Error]:', res.status, errText);
      return {sentViaResend: false};
    }

    return {sentViaResend: true};
  } catch (err) {
    console.error('[Resend Network Error]:', err);
    return {sentViaResend: false};
  }
}

export async function sendWelcomeEmail(params: {
  email: string;
  firstName: string;
}): Promise<void> {
  const greeting = params.firstName ? `Hi ${params.firstName},` : 'Hello,';
  const loginUrl = `${env.FRONTEND_URL.replace(/\/+$/, '')}/login`;

  await sendTransactionalEmail({
    to: params.email,
    subject: 'Welcome to FileConvert.app — Your account is ready',
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #111827;">
        <h2 style="margin: 0 0 12px; font-size: 20px;">Welcome to FileConvert.app</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #374151;">${greeting}</p>
        <p style="font-size: 14px; line-height: 1.6; color: #374151;">
          Your free account has been created. You now have access to 10 daily conversion and OCR tasks, saved presets, favorite tools, and automatic 1-hour file cleanup.
        </p>
        <p style="margin: 24px 0;">
          <a href="${loginUrl}" style="display: inline-block; background: #1d4ed8; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-size: 14px; font-weight: 600;">
            Sign in to your account
          </a>
        </p>
        <p style="font-size: 12px; color: #6b7280;">
          All uploaded and converted files are automatically deleted within 1 hour.
        </p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail(params: {
  email: string;
  firstName?: string;
  resetUrl: string;
}): Promise<{sentViaResend: boolean}> {
  const greeting = params.firstName ? `Hi ${params.firstName},` : 'Hello,';

  if (!env.RESEND_API_KEY.trim()) {
    console.log(`\n========================================`);
    console.log(`[PASSWORD RESET LINK FOR ${params.email}]:`);
    console.log(params.resetUrl);
    console.log(`========================================\n`);
  }

  return sendTransactionalEmail({
    to: params.email,
    subject: 'Reset your FileConvert.app password',
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #111827;">
        <h2 style="margin: 0 0 12px; font-size: 20px;">Password Reset Request</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #374151;">${greeting}</p>
        <p style="font-size: 14px; line-height: 1.6; color: #374151;">
          We received a request to reset the password for your FileConvert.app account. Click the button below to choose a new password. This link expires in 30 minutes.
        </p>
        <p style="margin: 24px 0;">
          <a href="${params.resetUrl}" style="display: inline-block; background: #1d4ed8; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-size: 14px; font-weight: 600;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 12px; color: #6b7280;">
          If you did not request a password reset, you can safely ignore this email.
        </p>
      </div>
    `,
  });
}

export async function sendRegistrationOtpEmail(params: {
  email: string;
  firstName?: string;
  otpCode: string;
}): Promise<{sentViaResend: boolean}> {
  const greeting = params.firstName ? `Hi ${params.firstName},` : 'Hello,';

  console.log(`\n========================================`);
  console.log(`[6-DIGIT REGISTRATION OTP FOR ${params.email}]: ${params.otpCode}`);
  console.log(`========================================\n`);

  return sendTransactionalEmail({
    to: params.email,
    subject: `${params.otpCode} is your FileConvert.app verification code`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #111827; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="margin: 0 0 12px; font-size: 20px;">Verify your email address</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #374151;">${greeting}</p>
        <p style="font-size: 14px; line-height: 1.6; color: #374151;">
          Enter the 6-digit verification code below to activate your FileConvert.app account. This code expires in 10 minutes:
        </p>
        <div style="margin: 24px 0; padding: 16px; background: #f3f4f6; border-radius: 8px; text-align: center;">
          <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #111827;">
            ${params.otpCode}
          </span>
        </div>
        <p style="font-size: 12px; color: #6b7280;">
          If you did not create a FileConvert.app account, you can safely ignore this email.
        </p>
      </div>
    `,
  });
}