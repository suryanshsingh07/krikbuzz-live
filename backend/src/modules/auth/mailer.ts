import nodemailer from 'nodemailer';
import { config } from '../../config.js';

export function isSmtpConfigured(): boolean {
  return Boolean(config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASS);
}

export async function sendPasswordResetEmail(params: {
  to: string;
  name: string;
  resetUrl: string;
  expiresMinutes: number;
}): Promise<{ delivered: boolean }> {
  if (!isSmtpConfigured()) {
    if (config.NODE_ENV !== 'production') {
      console.log(`[MAIL DEV] Password reset link for ${params.to}: ${params.resetUrl}`);
    }
    return { delivered: false };
  }

  const transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    auth: {
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
    },
  });

  const from = config.SMTP_FROM || config.SMTP_USER;
  await transporter.sendMail({
    from: `"Krikbuzz Live" <${from}>`,
    to: params.to,
    subject: 'Reset your Krikbuzz Live password (one-time link)',
    text: [
      `Hi ${params.name},`,
      '',
      'We received a request to reset the password for your Krikbuzz Live account.',
      'This link is valid for this email address only, can be used ONE time, and expires in ' +
        `${params.expiresMinutes} minutes:`,
      '',
      params.resetUrl,
      '',
      'If you did not request this, you can safely ignore this email.',
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #171A18; background: #F4F1EA; padding: 24px; border: 2px solid #171A18;">
        <h2 style="margin: 0 0 8px; color: #0F4D3A; letter-spacing: 0.04em; text-transform: uppercase;">Krikbuzz Live</h2>
        <p style="margin: 0 0 12px;">Hi ${params.name.replace(/</g, '&lt;')},</p>
        <p style="margin: 0 0 16px;">Use this one-time link to reset the password for <strong>${params.to.replace(/</g, '&lt;')}</strong>. It expires in <strong>${params.expiresMinutes} minutes</strong> and stops working immediately after one use.</p>
        <p style="margin: 0 0 20px;">
          <a href="${params.resetUrl}" style="display: inline-block; background: #0F4D3A; color: #FFFFFF; text-decoration: none; font-weight: 700; padding: 12px 20px; border: 1.5px solid #171A18;">Reset Password</a>
        </p>
        <p style="margin: 0; font-size: 12px; color: #555;">If you did not request this password reset, you can safely ignore this email.</p>
      </div>
    `,
  });

  return { delivered: true };
}
