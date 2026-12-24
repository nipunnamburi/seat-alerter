import { render } from "@react-email/render";
import nodemailer from "nodemailer";
import { Resend } from "resend";
import {
  SeatOpenedEmail,
  buildSeatOpenedSubject,
  type SeatOpenedEmailProps,
} from "@/backend/emails/SeatOpenedEmail";

export interface EmailSendResult {
  sent: boolean;
  provider: "resend" | "gmail_smtp" | "preview_only";
  subject: string;
  messageId?: string;
  note: string;
}

/**
 * Send seat-opened alert via Resend, falling back to Gmail SMTP (`nodemailer`),
 * and cleanly reporting `preview_only` when no email credentials are configured locally.
 */
export async function sendSeatOpenedAlertEmail(
  to: string,
  props: SeatOpenedEmailProps
): Promise<EmailSendResult> {
  const exactSeats = props.clusters.map((c) => c.label).join(", ");
  const subject = buildSeatOpenedSubject({
    exactSeats,
    movieTitle: props.movieTitle,
    venueName: props.venueName,
    timeIST: props.showTimeIst,
  });

  const html = await render(SeatOpenedEmail(props));
  const fromAddress =
    process.env.EMAIL_FROM || "Seat Watch <alerts@seatwatch.local>";

  // 1. Primary: Resend
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const resend = new Resend(resendKey);
      const { data, error } = await resend.emails.send({
        from: fromAddress,
        to,
        subject,
        html,
      });
      if (error) {
        console.warn("[seat-watch] Resend error, trying SMTP fallback:", error);
      } else {
        return {
          sent: true,
          provider: "resend",
          subject,
          messageId: data?.id,
          note: `Sent via Resend to ${to}`,
        };
      }
    } catch (err) {
      console.warn("[seat-watch] Resend threw, trying SMTP fallback:", err);
    }
  }

  // 2. Fallback: Gmail SMTP
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (gmailUser && gmailPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });
      const info = await transporter.sendMail({
        from: `"Seat Watch" <${gmailUser}>`,
        to,
        subject,
        html,
      });
      return {
        sent: true,
        provider: "gmail_smtp",
        subject,
        messageId: info.messageId,
        note: `Sent via Gmail SMTP to ${to}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        sent: false,
        provider: "preview_only",
        subject,
        note: `SMTP send failed (${msg}). Configure RESEND_API_KEY or valid Gmail App Password.`,
      };
    }
  }

  // 3. No mail credentials configured in local dev
  return {
    sent: false,
    provider: "preview_only",
    subject,
    note: "No email provider configured (set RESEND_API_KEY or GMAIL_USER + GMAIL_APP_PASSWORD). Diff and alert log were recorded.",
  };
}
