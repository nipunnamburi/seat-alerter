"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from "lucide-react";
import { addDaysIso, getTodayIst } from "@/shared/seat-watch/date";
import type { PlatformTheme } from "@/shared/seat-watch/types";

interface InlineCalendarProps {
  value: string; // YYYY-MM-DD
  onChange: (isoDate: string) => void;
  theme: PlatformTheme;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function toIso(year: number, monthZeroIdx: number, day: number): string {
  return `${year}-${String(monthZeroIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function InlineCalendar({ value, onChange, theme }: InlineCalendarProps) {
  const todayIso = useMemo(() => getTodayIst(), []);
  const tomorrowIso = useMemo(() => addDaysIso(todayIso, 1), [todayIso]);

  const initial = parseIsoParts(value) ?? parseIsoParts(todayIso)!;
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);

  // Auto-jump visible month whenever the selected date changes externally (e.g. Auto-Fill)
  useEffect(() => {
    const parsed = parseIsoParts(value);
    if (!parsed) return;
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
  }, [value]);

  const gridCells = useMemo(() => {
    const firstDayOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
    const startWeekday = firstDayOfMonth.getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();

    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIso(viewYear, viewMonth, d), day: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ iso: null, day: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="rounded-xl border border-[#27272A] bg-[#121215] p-3.5">
      {/* Header + Shortcuts */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarIcon className="h-3.5 w-3.5" style={{ color: theme.accent }} />
          <span className="font-mono text-xs font-medium uppercase tracking-wider text-zinc-400">
            Show Date
          </span>
          <span
            className="rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
            style={{ backgroundColor: theme.soft, color: theme.accent }}
          >
            {value}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChange(todayIso)}
            className="rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors"
            style={
              value === todayIso
                ? {
                    backgroundColor: theme.soft,
                    borderColor: theme.border,
                    color: theme.accent,
                  }
                : {
                    backgroundColor: "#18181B",
                    borderColor: "#27272A",
                    color: "#A1A1AA",
                  }
            }
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onChange(tomorrowIso)}
            className="rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors"
            style={
              value === tomorrowIso
                ? {
                    backgroundColor: theme.soft,
                    borderColor: theme.border,
                    color: theme.accent,
                  }
                : {
                    backgroundColor: "#18181B",
                    borderColor: "#27272A",
                    color: "#A1A1AA",
                  }
            }
          >
            Tomorrow
          </button>
        </div>
      </div>

      {/* Month navigation */}
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={goPrevMonth}
          aria-label="Previous month"
          className="rounded-md border border-[#27272A] bg-[#18181B] p-1 text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-100"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <div className="text-xs font-semibold tracking-wide text-zinc-200">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </div>
        <button
          type="button"
          onClick={goNextMonth}
          aria-label="Next month"
          className="rounded-md border border-[#27272A] bg-[#18181B] p-1 text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-100"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Weekday headers */}
      <div className="mb-1 grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="py-1 font-mono text-[10px] font-medium uppercase text-zinc-500"
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Days grid */}
      <div className="grid grid-cols-7 gap-1">
        {gridCells.map((cell, idx) => {
          if (!cell.iso || cell.day === null) {
            return <div key={`empty-${idx}`} className="h-8" />;
          }
          const isSelected = cell.iso === value;
          const isToday = cell.iso === todayIso;
          const isPast = cell.iso < todayIso;

          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onChange(cell.iso!)}
              className={`relative flex h-8 items-center justify-center rounded-lg font-mono text-xs transition-all ${
                isSelected
                  ? "font-bold text-white shadow-sm"
                  : isPast
                    ? "text-zinc-600 hover:bg-zinc-800/60 hover:text-zinc-400"
                    : "text-zinc-300 hover:bg-zinc-800"
              }`}
              style={
                isSelected
                  ? {
                      backgroundColor: theme.button,
                      boxShadow: `0 0 0 1px ${theme.accent}`,
                    }
                  : isToday
                    ? {
                        border: `1px solid ${theme.border}`,
                        backgroundColor: theme.soft,
                      }
                    : undefined
              }
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}
