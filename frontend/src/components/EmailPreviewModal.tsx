"use client";

import React from "react";
import { ArrowUpRight, CheckCircle2, Mail, Ticket, X } from "lucide-react";
import { PLATFORM_THEMES } from "@/shared/lib/platform-theme";
import type { PlatformId, TicketAlert } from "@/shared/types/alert";

interface EmailPreviewModalProps {
  platform?: PlatformId;
  isOpen: boolean;
  emailType: "confirmation" | "tickets-opened";
  alert: TicketAlert | null;
  onClose: () => void;
  onOpenLookupDrawer: () => void;
}

export function EmailPreviewModal({
  platform = "district",
  isOpen,
  emailType,
  alert,
  onClose,
  onOpenLookupDrawer,
}: EmailPreviewModalProps) {
  if (!isOpen || !alert) return null;

  const theme = PLATFORM_THEMES[platform];
  const subjectPrefix = platform === "bookmyshow" ? "[BookMyShow] " : "";

  const isConfirmation = emailType === "confirmation";
  const showtimes = alert.simulatedShowtimes || [
    "07:15 AM",
    "11:00 AM",
    "02:45 PM",
    "06:30 PM",
    "10:15 PM",
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#27272a] bg-[#121215] shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-[#27272a] bg-[#09090b] px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
            <Mail className={`h-3.5 w-3.5 ${theme.accentText}`} />
            <span>
              {isConfirmation
                ? "Email #1 Preview — Alert Confirmed"
                : "Email #2 Preview — Tickets Just Opened"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close email preview"
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Email Headers */}
        <div className="space-y-1 border-b border-[#27272a] bg-[#09090b]/60 px-5 py-3 text-[11px] text-zinc-400">
          <div className="flex justify-between">
            <span>
              <strong className="text-zinc-300">From:</strong> Seat Alerter
              &lt;alerts@seatalerter.in&gt;
            </span>
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
              via Resend
            </span>
          </div>
          <div>
            <strong className="text-zinc-300">To:</strong> {alert.email}
          </div>
          <div>
            <strong className="text-zinc-300">Subject:</strong>{" "}
            <span className="text-zinc-100">
              {isConfirmation
                ? `${subjectPrefix}Alert Active: ${alert.movieTitle} at ${alert.theatreName}`
                : `${subjectPrefix}🎟️ Tickets Just Opened: ${alert.movieTitle} (${alert.dateLabel})!`}
            </span>
          </div>
        </div>

        {/* Email Body */}
        <div className="p-6">
          <div className="mb-4 flex items-center gap-2">
            <div className={`flex h-7 w-7 items-center justify-center rounded-md ${theme.countBadge}`}>
              <Ticket className="h-3.5 w-3.5" />
            </div>
            <span className="text-sm font-semibold text-zinc-100">
              Seat Alerter
            </span>
          </div>

          {isConfirmation ? (
            <div className="space-y-4">
              <div className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${theme.badgePill}`}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Alert Confirmed &amp; Monitoring
              </div>

              <p className="text-xs leading-relaxed text-zinc-300">
                We&apos;re watching Hyderabad theatre listings every minute for
                your show. You&apos;ll receive an instant email the moment
                bookings go live:
              </p>

              <div className="rounded-xl border border-[#27272a] bg-[#09090b] p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Movie</span>
                  <span className="font-medium text-zinc-100">
                    {alert.movieTitle}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Theatre</span>
                  <span className="font-medium text-zinc-100">
                    {alert.theatreName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Target Date</span>
                  <span className="font-mono-num font-medium text-zinc-100">
                    {alert.dateLabel}
                  </span>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-zinc-400">
                Want to cancel or check your active alerts? Visit Seat Alerter
                and click{" "}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLookupDrawer();
                  }}
                  className={`font-medium underline underline-offset-2 cursor-pointer ${theme.linkAccent}`}
                >
                  Manage / Close Alerts
                </button>{" "}
                using <span className="text-zinc-200">{alert.email}</span>.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Bookings Live Now • Alert Auto-Closed
              </div>

              <h3 className="text-base font-semibold text-zinc-100">
                🎟️ Tickets Just Opened for {alert.movieTitle}!
              </h3>

              <p className="text-xs leading-relaxed text-zinc-300">
                <strong className="text-zinc-100">{alert.theatreName}</strong>{" "}
                just added shows for{" "}
                <span className="font-mono-num text-zinc-100">
                  {alert.dateLabel}
                </span>
                :
              </p>

              <div className="flex flex-wrap gap-2">
                {showtimes.map((time) => (
                  <span
                    key={time}
                    className="font-mono-num rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300"
                  >
                    {time}
                  </span>
                ))}
              </div>

              <div className="pt-1">
                <a
                  href={alert.districtUrl || theme.bookingBaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors"
                >
                  <span>{theme.bookingCtaLabel}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
