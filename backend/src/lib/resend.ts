import { Resend } from "resend";

const apiKey = process.env.RESEND_API_KEY;

export const resend: Resend | null = apiKey ? new Resend(apiKey) : null;

export const RESEND_FROM_EMAIL =
  process.env.RESEND_FROM_EMAIL || "Seat Alerter <onboarding@resend.dev>";

export const APP_URL =
  process.env.NEXT_APP_URL || "http://localhost:3000";
