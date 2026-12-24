"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, MailSearch, Search, Trash2, X } from "lucide-react";
import { CITIES, parseCityCode, type CityCode } from "@/shared/lib/cities";
import { PLATFORM_THEMES } from "@/shared/lib/platform-theme";
import type { PlatformId, TicketAlert } from "@/shared/types/alert";

interface EmailLookupDrawerProps {
  platform?: PlatformId;
  city?: CityCode;
  previewAlerts?: TicketAlert[];
  isOpen: boolean;
  onClose: () => void;
  lastEnteredEmail: string;
  initialManageToken?: string;
  refreshTrigger?: number;
  onDeleteAlert: (
    id: string,
    auth: { email?: string; manageToken?: string }
  ) => Promise<boolean>;
}

export function EmailLookupDrawer({
  platform = "district",
  city = "hyderabad",
  previewAlerts,
  isOpen,
  onClose,
  lastEnteredEmail,
  initialManageToken,
  refreshTrigger = 0,
  onDeleteAlert,
}: EmailLookupDrawerProps) {
  const theme = PLATFORM_THEMES[platform];
  const [lookupEmail, setLookupEmail] = useState("");
  const [cityScope, setCityScope] = useState<"active" | "all">("active");
  const [alerts, setAlerts] = useState<TicketAlert[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const fetchAlertsForEmail = useCallback(
    async (emailValue: string) => {
      const trimmed = emailValue.trim().toLowerCase();
      if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        setAlerts([]);
        setHasSearched(false);
        setLookupError(null);
        return;
      }

      if (previewAlerts) {
        setAlerts(
          previewAlerts.filter(
            (a) =>
              a.email.toLowerCase() === trimmed &&
              (cityScope === "all" || parseCityCode(a.city) === city)
          )
        );
        setHasSearched(true);
        setLookupError(null);
        setIsLoading(false);
        return;
      }

      if (!initialManageToken) {
        setAlerts([]);
        setLookupError("Open the management link in your confirmation email.");
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setLookupError(null);
      setHasSearched(true);

      try {
        const endpoint =
          platform === "bookmyshow" ? "/api/bms/alerts" : "/api/alerts";
        const cityQuery = cityScope === "all" ? "all" : city;
        const res = await fetch(
          `${endpoint}?email=${encodeURIComponent(trimmed)}&city=${encodeURIComponent(cityQuery)}`,
          { cache: "no-store", headers: { Authorization: `Bearer ${initialManageToken}` } }
        );
        const data = (await res.json()) as {
          alerts?: TicketAlert[];
          error?: string;
        };
        if (!res.ok) {
          setLookupError(data.error || "Unable to fetch alerts.");
          setAlerts([]);
        } else {
          setAlerts(data.alerts ?? []);
        }
      } catch {
        setLookupError("Network error while looking up alerts.");
        setAlerts([]);
      } finally {
        setIsLoading(false);
      }
    },
    [city, cityScope, platform, previewAlerts, initialManageToken]
  );

  useEffect(() => {
    if (isOpen && lastEnteredEmail && !lookupEmail) {
      setLookupEmail(lastEnteredEmail);
    }
  }, [isOpen, lastEnteredEmail, lookupEmail]);

  useEffect(() => {
    if (!isOpen) return;
    if (!lookupEmail.trim()) {
      setAlerts([]);
      setHasSearched(false);
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchAlertsForEmail(lookupEmail);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [isOpen, lookupEmail, refreshTrigger, fetchAlertsForEmail]);

  if (!isOpen) return null;

  const handleDeleteClick = async (alert: TicketAlert) => {
    setDeletingId(alert.id);
    const ok = await onDeleteAlert(alert.id, {
      email: lookupEmail.trim().toLowerCase(),
      manageToken:
        initialManageToken ?? alert.manageToken,
    });
    if (ok) {
      setAlerts((prev) => prev.filter((a) => a.id !== alert.id));
    }
    setDeletingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lookup-drawer-title"
    >
      <div className="flex-1" onClick={onClose} />

      <aside className="flex h-full w-full max-w-md flex-col border-l border-[#27272a] bg-[#09090b] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#27272a] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${theme.countBadge}`}
            >
              <MailSearch className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="lookup-drawer-title"
                className="text-sm font-semibold text-zinc-100"
              >
                Manage / Close Alerts
              </h2>
              <p className="text-[11px] text-zinc-400">
                Open the management link in your confirmation email to view or close that alert.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Email Search Bar */}
        <div className="border-b border-[#27272a] p-5">
          <label
            htmlFor="lookup-email-input"
            className="mb-2 block text-xs font-medium text-zinc-300"
          >
            Email address used for this alert
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              id="lookup-email-input"
              type="email"
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
              placeholder="e.g. you@example.com"
              className={`h-10 w-full rounded-xl border border-[#27272a] bg-[#121215] pl-9 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 ${theme.inputFocus}`}
            />
            {lookupEmail && (
              <button
                type="button"
                onClick={() => setLookupEmail("")}
                aria-label="Clear email lookup"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Quick-fill Helper Pill + City Filter Toggle */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-[#27272a] bg-[#121215] p-0.5 text-[10px] font-medium">
              <button
                type="button"
                onClick={() => setCityScope("active")}
                className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
                  cityScope === "active"
                    ? theme.pillActive + " border"
                    : "border border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {CITIES[city].shortLabel} only
              </button>
              <button
                type="button"
                onClick={() => setCityScope("all")}
                className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
                  cityScope === "all"
                    ? theme.pillActive + " border"
                    : "border border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                All cities
              </button>
            </div>

            {lastEnteredEmail && (
              <button
                type="button"
                onClick={() => setLookupEmail(lastEnteredEmail)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${theme.outlineButton}`}
              >
                Use last email
              </button>
            )}
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-12 text-zinc-400">
              <Loader2
                className={`mb-2 h-5 w-5 animate-spin ${theme.accentText}`}
              />
              <p className="text-xs">Looking up your alerts...</p>
            </div>
          ) : lookupError ? (
            <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-4 text-center text-xs text-red-300">
              {lookupError}
            </div>
          ) : !lookupEmail.trim() || !hasSearched ? (
            <div className="rounded-xl border border-dashed border-[#27272a] bg-[#121215]/40 px-5 py-10 text-center">
              <MailSearch className="mx-auto mb-2.5 h-7 w-7 text-zinc-600" />
              <p className="text-xs font-medium text-zinc-300">
                Enter an email address above
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Use the address that received the confirmation email.
              </p>
            </div>
          ) : alerts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#27272a] bg-[#121215]/40 px-5 py-10 text-center">
              <p className="text-xs font-medium text-zinc-300">
                No alerts found for &ldquo;{lookupEmail.trim()}&rdquo;
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Create an alert on the home page to start tracking Hyderabad
                shows.
              </p>
            </div>
          ) : (
            alerts.map((alert) => {
              const isMonitoring = alert.status === "Monitoring";
              const isArchived = alert.movieStatus === "ARCHIVED";
              const isDeleting = deletingId === alert.id;
              return (
                <div
                  key={alert.id}
                  className="rounded-xl border border-[#27272a] bg-[#121215] p-4 transition-colors hover:border-zinc-700"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-zinc-100">
                          {alert.movieTitle}
                        </h3>
                        <span className="font-mono-num rounded border border-zinc-700/80 bg-zinc-900 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-zinc-300">
                          {CITIES[parseCityCode(alert.city)].shortLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {alert.theatreName}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isMonitoring
                            ? theme.statusPill
                            : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                        }`}
                      >
                        {isMonitoring ? "● Monitoring" : "✓ Tickets Opened"}
                      </span>
                      {isArchived && (
                        <span
                          title={
                            alert.archiveReason
                              ? `Archived: ${alert.archiveReason}`
                              : "Theatrical run has ended"
                          }
                          className="inline-flex items-center rounded-full border border-zinc-700/80 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-400"
                        >
                          Run ended
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[#27272a]/80 pt-3">
                    <span className="font-mono-num text-[11px] text-zinc-400">
                      {alert.dateLabel}
                    </span>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void handleDeleteClick(alert)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-400 hover:bg-red-500/20 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      <span>
                        {isDeleting ? "Closing..." : "Close & Delete Alert"}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
