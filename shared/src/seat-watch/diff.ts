import type {
  AvailableHistoryMap,
  SeatCluster,
  SeatHistoryEntry,
  SeatState,
  SeatStatesMap,
  TriggerReason,
} from "./types";

export const ALERT_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes
export const HOLD_RELEASE_RACE_GUARD_MS = 60 * 1000; // 60 seconds
export const MAX_SNAPSHOTS_PER_WATCH = 20;

export interface ParsedSeatId {
  raw: string;
  row: string;
  num: number;
  section?: string;
}

export interface SeatFilterOptions {
  targetRows?: string[];
  targetSeats?: string[];
  seatRange?: string | null;
  minConsecutive?: number;
  watchHolds?: boolean;
}

export interface ParsedSeatRange {
  row?: string; // optional row prefix e.g. "G" from "G5–G10"
  start: number;
  end: number;
}

export interface DiffResult {
  newlyUnblockedSeats: string[];
  holdReleasedSeats: string[];
  allMatchedSeats: string[];
  clusters: SeatCluster[];
  updatedHistory: AvailableHistoryMap;
  triggerReason: "NEWLY_UNBLOCKED_ROW" | "HOLD_RELEASED" | "MIXED" | null;
}

/**
 * Parse a seat ID such as "D5", "AA12", "g-07", or "Row D - 5".
 */
export function parseSeatId(seatId: string): ParsedSeatId | null {
  const cleaned = seatId.trim().toUpperCase().replace(/\s+/g, "");
  const match = cleaned.match(/^(?:([A-Z0-9_]+)::)?([A-Z]{1,3})-?(\d{1,3})$/);
  if (!match) return null;
  return {
    raw: `${match[1] ? match[1] + "::" : ""}${match[2]}${Number(match[3])}`,
    section: match[1],
    row: match[2],
    num: Number(match[3]),
  };
}

/**
 * Normalize target rows input such as ["d", " E , f "] -> ["D", "E", "F"].
 */
export function normalizeTargetRows(
  input: string[] | string | null | undefined
): string[] {
  if (!input) return [];
  const rawParts = Array.isArray(input) ? input : [input];
  const seen = new Set<string>();
  const rows: string[] = [];

  for (const part of rawParts) {
    for (const token of part.split(/[,;\s]+/)) {
      const cleaned = token.trim().toUpperCase();
      if (/^[A-Z]{1,3}$/.test(cleaned) && !seen.has(cleaned)) {
        seen.add(cleaned);
        rows.push(cleaned);
      }
    }
  }
  return rows;
}

/**
 * Parse seat range filter supporting ASCII hyphen `-`, en-dash `–`, and em-dash `—`.
 * Examples: "1–12", "1-12", "G5–G10", "G5-10", "D8".
 */
export function parseSeatRange(
  input: string | null | undefined
): ParsedSeatRange | null {
  if (!input) return null;
  const normalized = input
    .trim()
    .toUpperCase()
    .replace(/[\u2012\u2013\u2014\u2015\u2212]/g, "-")
    .replace(/\s+/g, "");
  if (!normalized) return null;

  // Row-prefixed range e.g. G5-G10 or G5-10
  const rowRange = normalized.match(/^([A-Z]{1,3})(\d{1,3})-(?:[A-Z]{1,3})?(\d{1,3})$/);
  if (rowRange) {
    const a = Number(rowRange[2]);
    const b = Number(rowRange[3]);
    return {
      row: rowRange[1],
      start: Math.min(a, b),
      end: Math.max(a, b),
    };
  }

  // Numeric-only range e.g. 1-12
  const numRange = normalized.match(/^(\d{1,3})-(\d{1,3})$/);
  if (numRange) {
    const a = Number(numRange[1]);
    const b = Number(numRange[2]);
    return {
      start: Math.min(a, b),
      end: Math.max(a, b),
    };
  }

  // Single seat e.g. G5 or 8
  const singleRowSeat = normalized.match(/^([A-Z]{1,3})(\d{1,3})$/);
  if (singleRowSeat) {
    const n = Number(singleRowSeat[2]);
    return { row: singleRowSeat[1], start: n, end: n };
  }
  const singleNum = normalized.match(/^(\d{1,3})$/);
  if (singleNum) {
    const n = Number(singleNum[1]);
    return { start: n, end: n };
  }

  return null;
}

export function seatMatchesFilters(
  seatId: string,
  filters: SeatFilterOptions
): boolean {
  const parsed = parseSeatId(seatId);
  if (!parsed) return false;

  if (filters.targetSeats?.length && !filters.targetSeats.includes(parsed.raw)) return false;

  const targetRows = normalizeTargetRows(filters.targetRows);
  if (targetRows.length > 0 && !targetRows.includes(parsed.row)) {
    return false;
  }

  const range = parseSeatRange(filters.seatRange);
  if (range) {
    if (range.row && parsed.row !== range.row) return false;
    if (parsed.num < range.start || parsed.num > range.end) return false;
  }

  return true;
}

/**
 * Group seats per row into consecutive seat runs (e.g., D4, D5, D6 -> cluster "D4–D6", count 3).
 * Keeps only runs with length >= minConsecutive.
 */
export function buildConsecutiveClusters(
  seatIds: string[],
  reason: TriggerReason,
  minConsecutive = 1
): SeatCluster[] {
  const byRow = new Map<string, ParsedSeatId[]>();

  for (const id of seatIds) {
    const parsed = parseSeatId(id);
    if (!parsed) continue;
    const group = `${parsed.section ? parsed.section + "::" : ""}${parsed.row}`;
    const list = byRow.get(group) ?? [];
    list.push(parsed);
    byRow.set(group, list);
  }

  const clusters: SeatCluster[] = [];
  const sortedRows = Array.from(byRow.keys()).sort();

  for (const row of sortedRows) {
    const seats = (byRow.get(row) ?? []).sort((a, b) => a.num - b.num);
    // Deduplicate seat numbers inside a row
    const deduped: ParsedSeatId[] = [];
    for (const s of seats) {
      if (deduped.length === 0 || deduped[deduped.length - 1].num !== s.num) {
        deduped.push(s);
      }
    }

    let run: ParsedSeatId[] = [];
    const flushRun = () => {
      if (run.length >= Math.max(1, minConsecutive)) {
        const first = run[0];
        const last = run[run.length - 1];
        const label = run.length === 1 ? first.raw : `${first.raw}–${last.raw}`;
        clusters.push({
          row,
          seatIds: run.map((r) => r.raw),
          label,
          count: run.length,
          reason,
        });
      }
      run = [];
    };

    for (const seat of deduped) {
      if (run.length === 0 || seat.num === run[run.length - 1].num + 1) {
        run.push(seat);
      } else {
        flushRun();
        run = [seat];
      }
    }
    flushRun();
  }

  return clusters;
}

/**
 * Compute seat-level diff between previous and current snapshot states.
 *
 * Rules:
 * 1. `NEWLY_UNBLOCKED_ROW`: Seat transitions from `blocked` (or previously absent) -> `available`,
 *    provided it was not previously observed `available` -> `held`/`booked` (which is a hold release).
 * 2. `HOLD_RELEASED` (~10-min checkout drop): Seat was previously seen `available` in history,
 *    then transitioned to `held` or `booked`, and is now `available` again.
 */
export function computeSeatDiff(params: {
  previousStates: SeatStatesMap | null;
  previousHistory: AvailableHistoryMap | null;
  currentStates: SeatStatesMap;
  filters?: SeatFilterOptions;
  now?: Date;
}): DiffResult {
  const {
    previousStates,
    previousHistory,
    currentStates,
    filters = {},
    now = new Date(),
  } = params;
  const nowIso = now.toISOString();
  const minConsecutive = Math.max(1, filters.minConsecutive ?? 1);
  const watchHolds = filters.watchHolds ?? true;

  const updatedHistory: AvailableHistoryMap = {};
  if (previousHistory) {
    for (const [key, entry] of Object.entries(previousHistory)) {
      updatedHistory[key] = { ...entry };
    }
  }

  const newlyUnblockedCandidates: string[] = [];
  const holdReleasedCandidates: string[] = [];

  for (const [rawSeatId, currState] of Object.entries(currentStates)) {
    const parsed = parseSeatId(rawSeatId);
    const seatId = parsed ? parsed.raw : rawSeatId.toUpperCase();
    const prevState: SeatState | undefined =
      previousStates?.[rawSeatId] ?? previousStates?.[seatId];
    const prevHist: SeatHistoryEntry = updatedHistory[seatId] ?? {};

    if (previousStates) {
      if (currState === "available" && prevState !== "available") {
        const isHoldRelease =
          (prevState === "held" || prevState === "booked") &&
          Boolean(prevHist.lastAvailableAt);
        const isNewlyUnblocked =
          prevState === "blocked" ||
          prevState === undefined ||
          !prevHist.lastAvailableAt;

        if (isHoldRelease) {
          if (watchHolds && seatMatchesFilters(seatId, filters)) {
            holdReleasedCandidates.push(seatId);
          }
        } else if (isNewlyUnblocked) {
          if (seatMatchesFilters(seatId, filters)) {
            newlyUnblockedCandidates.push(seatId);
          }
        }
      }
    }

    // Update history tracking
    if (currState === "available") {
      updatedHistory[seatId] = {
        lastAvailableAt: nowIso,
        unavailableSince: undefined,
        lastState: "available",
      };
    } else {
      updatedHistory[seatId] = {
        lastAvailableAt: prevHist.lastAvailableAt,
        unavailableSince:
          prevState === "available" || !prevHist.unavailableSince
            ? nowIso
            : prevHist.unavailableSince,
        lastState: currState,
      };
    }
  }

  const newRowClusters = buildConsecutiveClusters(
    newlyUnblockedCandidates,
    "NEWLY_UNBLOCKED_ROW",
    minConsecutive
  );
  const holdClusters = watchHolds
    ? buildConsecutiveClusters(
        holdReleasedCandidates,
        "HOLD_RELEASED",
        minConsecutive
      )
    : [];

  const clusters = [...newRowClusters, ...holdClusters];
  const newlyUnblockedSeats = newRowClusters.flatMap((c) => c.seatIds);
  const holdReleasedSeats = holdClusters.flatMap((c) => c.seatIds);
  const allMatchedSeats = Array.from(
    new Set([...newlyUnblockedSeats, ...holdReleasedSeats])
  );

  let triggerReason: DiffResult["triggerReason"] = null;
  if (newRowClusters.length > 0 && holdClusters.length > 0) {
    triggerReason = "MIXED";
  } else if (newRowClusters.length > 0) {
    triggerReason = "NEWLY_UNBLOCKED_ROW";
  } else if (holdClusters.length > 0) {
    triggerReason = "HOLD_RELEASED";
  }

  return {
    newlyUnblockedSeats,
    holdReleasedSeats,
    allMatchedSeats,
    clusters,
    updatedHistory,
    triggerReason,
  };
}

/**
 * Build a deterministic dedupe key for a watch + matched seats + trigger reason.
 */
export function buildDedupeKey(
  watchId: string,
  seatIds: string[],
  triggerReason: string
): string {
  const sorted = [...seatIds].map((s) => s.toUpperCase()).sort().join(",");
  return `${watchId}:${triggerReason}:${sorted}`;
}

export interface AlertLogLike {
  dedupeKey: string;
  seatIds: string[];
  triggerReason: string;
  sentAt: Date;
  cooldownUntil: Date;
}

/**
 * Evaluate whether an alert should be sent or suppressed by cooldown.
 *
 * Rules:
 * - Suppress duplicate alerts within 15 minutes for consecutive polls.
 * - Immediately allow a fresh alert when a seat genuinely completes
 *   `available -> held/booked -> available` (`HOLD_RELEASED`), only guarding
 *   against a 60-second race window.
 */
export function shouldSendAlert(params: {
  recentLogs: AlertLogLike[];
  watchId: string;
  matchedSeats: string[];
  triggerReason: "NEWLY_UNBLOCKED_ROW" | "HOLD_RELEASED" | "MIXED";
  hasGenuineHoldRelease: boolean;
  now?: Date;
}): { send: boolean; reason: string; dedupeKey: string; cooldownUntil: Date } {
  const {
    recentLogs,
    watchId,
    matchedSeats,
    triggerReason,
    hasGenuineHoldRelease,
    now = new Date(),
  } = params;

  const dedupeKey = buildDedupeKey(watchId, matchedSeats, triggerReason);
  const cooldownUntil = new Date(now.getTime() + ALERT_COOLDOWN_MS);
  const normalizedTarget = new Set(matchedSeats.map((s) => s.toUpperCase()));

  for (const log of recentLogs) {
    const elapsedMs = now.getTime() - log.sentAt.getTime();
    const sharesSeats = log.seatIds.some((s) =>
      normalizedTarget.has(s.toUpperCase())
    );
    const sameKey = log.dedupeKey === dedupeKey;

    if (!sameKey && !sharesSeats) continue;

    if (hasGenuineHoldRelease) {
      // Allow immediate re-alert for genuine hold release outside 60s race window
      if (elapsedMs < HOLD_RELEASE_RACE_GUARD_MS) {
        return {
          send: false,
          reason: `Suppressed by 60s race guard (${Math.ceil((HOLD_RELEASE_RACE_GUARD_MS - elapsedMs) / 1000)}s left).`,
          dedupeKey,
          cooldownUntil,
        };
      }
      continue;
    }

    // Standard 15-minute cooldown for consecutive polls
    if (log.cooldownUntil.getTime() > now.getTime()) {
      return {
        send: false,
        reason: `Suppressed by 15-min cooldown until ${log.cooldownUntil.toISOString()}.`,
        dedupeKey,
        cooldownUntil,
      };
    }
  }

  return {
    send: true,
    reason: hasGenuineHoldRelease
      ? "Fresh alert allowed for genuine HOLD_RELEASED event."
      : "No active cooldown conflict.",
    dedupeKey,
    cooldownUntil,
  };
}

export function countSeatStates(seatStates: SeatStatesMap): {
  totalSeats: number;
  availableCount: number;
} {
  const values = Object.values(seatStates);
  return {
    totalSeats: values.length,
    availableCount: values.filter((v) => v === "available").length,
  };
}

/**
 * Generate a realistic baseline + transitioned snapshot pair that satisfies the watch filters
 * and exercises both `NEWLY_UNBLOCKED_ROW` and `HOLD_RELEASED` transitions.
 */
export function buildSimulationSnapshots(filters: SeatFilterOptions): {
  baselineStates: SeatStatesMap;
  baselineHistory: AvailableHistoryMap;
  transitionedStates: SeatStatesMap;
} {
  const minConsecutive = Math.max(1, filters.minConsecutive ?? 1);
  const targetRows = normalizeTargetRows(filters.targetRows);
  const range = parseSeatRange(filters.seatRange);

  const primaryRow = range?.row || targetRows[0] || "D";
  const secondaryRow =
    targetRows[1] ||
    (primaryRow === "G" ? "F" : String.fromCharCode(primaryRow.charCodeAt(0) + 1));

  const startNum = range ? range.start : 4;
  const maxNum = range ? range.end : Math.max(12, startNum + minConsecutive * 2 + 2);
  const span = Math.max(minConsecutive, Math.min(minConsecutive + 1, maxNum - startNum + 1));

  // First cluster (NEWLY_UNBLOCKED_ROW): blocked -> available
  const unblockRow = primaryRow;
  const unblockNums: number[] = [];
  for (let i = 0; i < span && startNum + i <= maxNum; i++) {
    unblockNums.push(startNum + i);
  }
  if (unblockNums.length < minConsecutive) {
    unblockNums.length = 0;
    for (let i = 0; i < minConsecutive; i++) unblockNums.push(startNum + i);
  }

  // Second cluster (HOLD_RELEASED): previously available -> held -> available
  const holdRow = range?.row ? primaryRow : secondaryRow;
  let holdStart = range?.row ? startNum + unblockNums.length + 1 : startNum;
  if (range && holdStart + minConsecutive - 1 > range.end) {
    holdStart = range.start;
  }
  const holdNums: number[] = [];
  for (let i = 0; i < Math.max(1, Math.min(2, minConsecutive)); i++) {
    holdNums.push(holdStart + i);
  }
  // If same row and overlapping with unblockNums, ensure non-overlapping fallback
  if (holdRow === unblockRow && holdNums.some((n) => unblockNums.includes(n))) {
    const after = Math.max(...unblockNums) + 2;
    holdNums.length = 0;
    for (let i = 0; i < minConsecutive; i++) holdNums.push(after + i);
  }

  const baselineStates: SeatStatesMap = {};
  const baselineHistory: AvailableHistoryMap = {};
  const transitionedStates: SeatStatesMap = {};

  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const twelveMinutesAgo = new Date(Date.now() - 12 * 60 * 1000).toISOString();

  // Populate surrounding hall seats as booked/available background
  const rows = Array.from(new Set([unblockRow, holdRow, "C", "E", "F"]));
  for (const r of rows) {
    for (let n = 1; n <= 12; n++) {
      const id = `${r}${n}`;
      baselineStates[id] = n <= 3 || n >= 10 ? "available" : "booked";
      transitionedStates[id] = baselineStates[id];
    }
  }

  // Set up NEWLY_UNBLOCKED_ROW seats: blocked -> available
  for (const n of unblockNums) {
    const id = `${unblockRow}${n}`;
    baselineStates[id] = "blocked";
    transitionedStates[id] = "available";
  }

  // Set up HOLD_RELEASED seats: previously available -> held -> available
  for (const n of holdNums) {
    const id = `${holdRow}${n}`;
    baselineStates[id] = "held";
    baselineHistory[id] = {
      lastAvailableAt: twelveMinutesAgo,
      unavailableSince: tenMinutesAgo,
      lastState: "held",
    };
    transitionedStates[id] = "available";
  }

  return { baselineStates, baselineHistory, transitionedStates };
}
