import type * as React from "react";
import { render } from "@react-email/components";
import nodemailer from "nodemailer";
import { canSendDailyEmails, incrementDailyEmailCount } from "@/backend/lib/redis";
import { RESEND_FROM_EMAIL, resend } from "@/backend/lib/resend";

export type EmailProvider = "gmail_smtp" | "resend" | "none";

export interface EmailMessage {
  to: string;
  subject: string;
  react: React.ReactElement;
}

function getSmtpConfig(): {
  user: string;
  pass: string;
  from: string;
} | null {
  const user = process.env.SMTP_USER?.trim();
  const rawPass = process.env.SMTP_PASS?.trim();
  if (!user || !rawPass) return null;

  // Strip spaces in case the user pasted a 16-char Google App Password with spaces
  const pass = rawPass.replace(/\s+/g, "");
  const from =
    process.env.SMTP_FROM_EMAIL?.trim() || `Seat Alerter <${user}>`;
  return { user, pass, from };
}

export function getActiveEmailProvider(): EmailProvider {
  if (getSmtpConfig()) return "gmail_smtp";
  if (resend) return "resend";
  return "none";
}

function createGmailTransporter(
  smtp: { user: string; pass: string },
  pooled = false
) {
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    pool: pooled,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });
}

/**
 * Sends a single transactional React Email via Gmail SMTP (when SMTP_USER/SMTP_PASS are set)
 * or falls back to Resend.
 */
export async function sendSingleEmail(message: EmailMessage): Promise<{
  sent: boolean;
  provider: EmailProvider;
  error?: string;
}> {
  const smtp = getSmtpConfig();

  if (smtp) {
    if (!(await canSendDailyEmails(1))) {
      return {
        sent: false,
        provider: "gmail_smtp",
        error: "Daily email limit reached",
      };
    }

    try {
      const [html, text] = await Promise.all([
        render(message.react),
        render(message.react, { plainText: true }),
      ]);

      const transporter = createGmailTransporter(smtp, false);
      await transporter.sendMail({
        from: smtp.from,
        to: message.to,
        subject: message.subject,
        html,
        text,
      });

      await incrementDailyEmailCount(1);
      return { sent: true, provider: "gmail_smtp" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gmail SMTP send failed";
      console.error("Gmail SMTP send failed:", err);
      return { sent: false, provider: "gmail_smtp", error: msg };
    }
  }

  if (resend) {
    if (!(await canSendDailyEmails(1))) {
      return {
        sent: false,
        provider: "resend",
        error: "Daily email limit reached",
      };
    }

    try {
      const res = await resend.emails.send({
        from: RESEND_FROM_EMAIL,
        to: message.to,
        subject: message.subject,
        react: message.react,
      });

      if (res.error) {
        console.error("Resend send error:", res.error);
        return { sent: false, provider: "resend", error: res.error.message };
      }

      await incrementDailyEmailCount(1);
      return { sent: true, provider: "resend" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Resend send failed";
      console.error("Resend send failed:", err);
      return { sent: false, provider: "resend", error: msg };
    }
  }

  return {
    sent: false,
    provider: "none",
    error: "No email provider configured",
  };
}

/**
 * Sends a batch of transactional React Emails using a pooled Gmail SMTP connection
 * or Resend's batch API. Returns successfully sent recipient indices.
 */
export async function sendBatchEmails(messages: EmailMessage[]): Promise<{
  sentIndices: number[];
  provider: EmailProvider;
}> {
  if (messages.length === 0) {
    return { sentIndices: [], provider: getActiveEmailProvider() };
  }

  const smtp = getSmtpConfig();

  if (smtp) {
    const transporter = createGmailTransporter(smtp, true);
    const sentIndices: number[] = [];

    try {
      for (let i = 0; i < messages.length; i++) {
        const msg = messages[i];
        try {
          const [html, text] = await Promise.all([
            render(msg.react),
            render(msg.react, { plainText: true }),
          ]);
          await transporter.sendMail({
            from: smtp.from,
            to: msg.to,
            subject: msg.subject,
            html,
            text,
          });
          sentIndices.push(i);
        } catch (err) {
          console.error(`Gmail SMTP batch item ${i} failed:`, err);
        }
      }
    } finally {
      transporter.close();
    }

    if (sentIndices.length > 0) {
      await incrementDailyEmailCount(sentIndices.length);
    }

    return { sentIndices, provider: "gmail_smtp" };
  }

  if (resend) {
    const sentIndices: number[] = [];
    for (let offset = 0; offset < messages.length; offset += 100) {
      const chunk = messages.slice(offset, offset + 100);
      const batchResult = await resend.batch.send(
        chunk.map((item) => ({
          from: RESEND_FROM_EMAIL,
          to: item.to,
          subject: item.subject,
          react: item.react,
        }))
      );

      if (!batchResult.error) {
        for (let j = 0; j < chunk.length; j++) {
          sentIndices.push(offset + j);
        }
        await incrementDailyEmailCount(chunk.length);
      } else {
        console.error("Resend batch send error:", batchResult.error);
      }
    }

    return { sentIndices, provider: "resend" };
  }

  return { sentIndices: [], provider: "none" };
}
