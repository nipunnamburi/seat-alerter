"use client";

import React, { useMemo, useState } from "react";
import { Bookmark, Check, Copy, Terminal, X } from "lucide-react";
import { buildSeatWatchBookmarklet } from "@/shared/seat-watch/bookmarklet";
import type { PlatformTheme } from "@/shared/seat-watch/types";

interface IngestHelperModalProps {
  open: boolean;
  onClose: () => void;
  email: string;
  theme: PlatformTheme;
  sourceUrl?: string;
  watchId?: string;
}

export function IngestHelperModal({
  open,
  onClose,
  email,
  theme,
  sourceUrl,
  watchId,
}: IngestHelperModalProps) {
  const [token, setToken] = useState("local-dev-ingest-token");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const appUrl =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

  const bookmarkletHref = useMemo(
    () =>
      buildSeatWatchBookmarklet({
        appUrl,
        ingestToken: token,
        email: email || "you@example.com",
      }),
    [appUrl, token, email]
  );

  const quote = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'";
  const cliCommand = `SEAT_WATCH_APP_URL=${quote(appUrl)} \\
SEAT_WATCH_INGEST_TOKEN=${quote(token)} \\
SEAT_WATCH_ID=${quote(watchId || '<saved-watch-id>')} \\
SEAT_WATCH_URL=${quote(sourceUrl || '<selected-show-url>')} \\
npm run worker:watch-seats`;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#27272A] bg-[#111114] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#27272A] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Capture a seating plan
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Import a browser capture to select seats; run the worker for ongoing monitoring.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#27272A] bg-[#18181B] p-1.5 text-zinc-400 hover:text-zinc-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Token Input */}
          <div>
            <label className="mb-1.5 block font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Local API Ingest Token (SEAT_WATCH_INGEST_TOKEN)
            </label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-xs text-zinc-100 focus:outline-none"
            />
          </div>

          {/* 1-Click Bookmarklet */}
          <div className="rounded-xl border border-[#27272A] bg-[#121215] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bookmark className="h-4 w-4" style={{ color: theme.accent }} />
                <span className="text-sm font-semibold text-zinc-100">
                  1. One-Click Browser Bookmarklet
                </span>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                Browser export
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Drag this button to your bookmarks bar. Open the exact seating plan and click the bookmark to download seat-watch-capture.json. Use “Import browser capture” in the form. No token is sent to the booking site. Unsupported layouts report an error.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <a
                href={bookmarkletHref}
                onClick={(e) => e.preventDefault()}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white"
                style={{ backgroundColor: theme.button }}
                title="Drag me to your browser bookmarks bar"
              >
                <Bookmark className="h-3.5 w-3.5" />
                Capture Seats → seat-watch
              </a>
              <button
                type="button"
                onClick={() => copyText(bookmarkletHref, "bookmarklet")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-3 py-2 font-mono text-xs text-zinc-300 hover:border-zinc-600"
              >
                {copiedKey === "bookmarklet" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === "bookmarklet" ? "Copied" : "Copy JS URI"}
              </button>
            </div>
          </div>

          {/* Local Playwright Worker */}
          <div className="rounded-xl border border-[#27272A] bg-[#121215] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4" style={{ color: theme.accent }} />
                <span className="text-sm font-semibold text-zinc-100">
                  2. Local Playwright Worker (scripts/watch-seats.ts)
                </span>
              </div>
              <button
                type="button"
                onClick={() => copyText(cliCommand, "cli")}
                className="inline-flex items-center gap-1 rounded-md border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[11px] text-zinc-300 hover:border-zinc-600"
              >
                {copiedKey === "cli" ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedKey === "cli" ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              For District, the worker opens Chrome and reads the seating plan. For BookMyShow, it checks published seats.movie snapshots every two minutes or longer. The command includes the saved watch ID and show URL.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-[#27272A] bg-[#09090B] p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
              {cliCommand}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
