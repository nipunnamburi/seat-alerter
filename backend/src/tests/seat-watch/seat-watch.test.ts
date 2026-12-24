import { describe, expect, it } from "vitest";
import {
  ALERT_COOLDOWN_MS,
  HOLD_RELEASE_RACE_GUARD_MS,
  buildConsecutiveClusters,
  buildDedupeKey,
  buildSimulationSnapshots,
  computeSeatDiff,
  normalizeTargetRows,
  parseSeatRange,
  seatMatchesFilters,
  shouldSendAlert,
} from "@/shared/seat-watch/diff";
import {
  extractDistrictShowtimesFromNextData,
  extractHtmlMetaFallback,
  isBlockedResponse,
} from "@/backend/lib/seat-watch/fetcher";
import {
  STRICT_COMPACT_DATE_REGEX,
  buildShowDeepLink,
  parseSeatWatchUrl,
} from "@/shared/seat-watch/parser";
import { buildSeatOpenedSubject } from "@/backend/emails/SeatOpenedEmail";
import type { AvailableHistoryMap, SeatStatesMap } from "@/shared/seat-watch/types";

describe("URL parser", () => {
  it("never misreads BMS movie IDs like ET00123456 as dates", () => {
    expect(STRICT_COMPACT_DATE_REGEX.test("/movies/hyderabad/devara/ET00123456")).toBe(false);
    expect(STRICT_COMPACT_DATE_REGEX.test("ET20261225")).toBe(false);
    expect(STRICT_COMPACT_DATE_REGEX.test("/20261225/")).toBe(true);
    expect(STRICT_COMPACT_DATE_REGEX.test("20261225")).toBe(true);

    const parsed = parseSeatWatchUrl(
      "https://in.bookmyshow.com/movies/hyderabad/pushpa-2-the-rule/ET00356724"
    );
    expect(parsed.platform).toBe("bookmyshow");
    expect(parsed.city).toBe("hyderabad");
    expect(parsed.movieTitle).toBe("Pushpa 2 The Rule");
    expect(parsed.movieCode).toBe("ET00356724");
    expect(parsed.showDate).toBeNull();
  });

  it("parses BookMyShow buytickets URL with compact date segment", () => {
    const parsed = parseSeatWatchUrl(
      "https://in.bookmyshow.com/buytickets/kalki-2898-ad-bengaluru/movie-blr-ET00352941-MT/20261225"
    );
    expect(parsed.platform).toBe("bookmyshow");
    expect(parsed.city).toBe("bengaluru");
    expect(parsed.movieTitle).toBe("Kalki 2898 Ad");
    expect(parsed.movieCode).toBe("ET00352941");
    expect(parsed.showDate).toBe("2026-12-25");
  });

  it("parses District movie URL and query hints", () => {
    const parsed = parseSeatWatchUrl(
      "https://www.district.in/movies/devara-telugu-movie-tickets-in-hyderabad-MV123456?fromdate=2026-12-24&time=19:30&venue=AMB+Cinemas&screen=Screen+1"
    );
    expect(parsed.platform).toBe("district");
    expect(parsed.city).toBe("hyderabad");
    expect(parsed.movieTitle).toBe("Devara");
    expect(parsed.language).toBe("Telugu");
    expect(parsed.showDate).toBe("2026-12-24");
    expect(parsed.showTimeIst).toBe("07:30 PM");
    expect(parsed.venueName).toBe("AMB Cinemas");
    expect(parsed.screen).toBe("Screen 1");
  });

  it("builds deep links with platform-appropriate date and seat hints", () => {
    const dist = buildShowDeepLink({
      sourceUrl: "https://www.district.in/movies/demo-MV123",
      platform: "district",
      showDate: "2026-12-25",
      seatIds: ["D4", "D5"],
    });
    expect(dist).toContain("fromdate=2026-12-25");
    expect(dist).toContain("seats=D4%2CD5");

    const bms = buildShowDeepLink({
      sourceUrl: "https://in.bookmyshow.com/movies/hyderabad/demo/ET00123456",
      platform: "bookmyshow",
      showDate: "2026-12-25",
      seatIds: ["G7", "G8"],
    });
    expect(bms).toContain("date=20261225");
    expect(bms).toContain("seats=G7%2CG8");
  });

  it("parses BMS /movies/{city}/{slug}/buytickets/{ETcode}/{YYYYMMDD} without grabbing ETcode as title", () => {
    const parsed = parseSeatWatchUrl(
      "https://in.bookmyshow.com/movies/hyderabad/pushpa-2-telugu/buytickets/ET00356724/20261226"
    );
    expect(parsed.platform).toBe("bookmyshow");
    expect(parsed.city).toBe("hyderabad");
    expect(parsed.movieTitle).toBe("Pushpa 2");
    expect(parsed.language).toBe("Telugu");
    expect(parsed.movieCode).toBe("ET00356724");
    expect(parsed.showDate).toBe("2026-12-26");
  });

  it("parses District /movies/{city}/{slug}/{venue} without treating city as title", () => {
    const parsed = parseSeatWatchUrl(
      "https://www.district.in/movies/bengaluru/devara-kannada/pvr-orion-mall?fromdate=2026-12-27&showTime=21:15"
    );
    expect(parsed.platform).toBe("district");
    expect(parsed.city).toBe("bengaluru");
    expect(parsed.movieTitle).toBe("Devara");
    expect(parsed.language).toBe("Kannada");
    expect(parsed.venueName).toBe("Pvr Orion Mall");
    expect(parsed.showDate).toBe("2026-12-27");
    expect(parsed.showTimeIst).toBe("09:15 PM");
  });

  it("decodes exact IST date and showtime from District seat-layout sessionid without turning frmtid into title", () => {
    const parsed = parseSeatWatchUrl(
      "https://www.district.in/movies/seat-layout/b4m2s9gsybr?encsessionid=1065725-35706__1798201800__484__2444856-obck4s-1065725&fromdate=2026-12-25&freeseating=false&fromsessions=&type=MOVIES&contentid=224943&sessionid=35706__1798201800__484__2444856"
    );
    expect(parsed.platform).toBe("district");
    expect(parsed.movieTitle).toBeNull();
    expect(parsed.venueName).toBeNull();
    expect(parsed.movieCode).toBe("224943");
    expect(parsed.showDate).toBe("2026-12-25");
    expect(parsed.showTimeIst).toBe("06:00 PM");
  });

  it("extracts fallback metadata from HTML og:title and JSON-LD", () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Pushpa 2 (Telugu) Movie Tickets | District" />
          <script type="application/ld+json">
            {"name":"Pushpa 2","inLanguage":"Telugu","startDate":"2026-12-26T19:30:00+05:30","location":{"name":"AMB Cinemas"}}
          </script>
        </head>
      </html>
    `;
    const meta = extractHtmlMetaFallback(html);
    expect(meta.movieTitle).toBe("Pushpa 2");
    expect(meta.language).toBe("Telugu");
    expect(meta.venueName).toBe("AMB Cinemas");
    expect(meta.showDate).toBe("2026-12-26");
    expect(meta.showTimeIst).toBe("07:30 PM");
  });
});

describe("District __NEXT_DATA__ & WAF detection", () => {
  it("extracts selectable showtimes from nested __NEXT_DATA__", () => {
    const nextData = {
      props: {
        pageProps: {
          movieName: "Sample Epic",
          cinemas: [
            {
              cinemaInfo: { name: "AMB Cinemas", area: "Gachibowli" },
              shows: [
                {
                  showDate: "2026-12-22",
                  showTimeText: "07:30 PM",
                  lang: "Telugu",
                  scrnFmt: "Dolby Atmos",
                },
                {
                  showDate: "2026-12-22",
                  showTimeText: "10:45 PM",
                  lang: "Telugu",
                  scrnFmt: "Laser",
                },
              ],
            },
          ],
        },
      },
    };
    const res = extractDistrictShowtimesFromNextData(
      nextData,
      "https://www.district.in/movies/sample-epic-MV999"
    );
    expect(res.movieTitle).toBe("Sample Epic");
    expect(res.showtimes).toHaveLength(2);
    expect(res.showtimes[0]).toMatchObject({
      cinemaName: "AMB Cinemas",
      showDate: "2026-12-22",
      showTimeIst: "07:30 PM",
      language: "Telugu",
      screenFormat: "Dolby Atmos",
    });
  });

  it("detects 403/429 and Cloudflare challenge HTML cleanly", () => {
    expect(isBlockedResponse(403, "Forbidden")).toBe(true);
    expect(isBlockedResponse(429, "Too Many Requests")).toBe(true);
    expect(
      isBlockedResponse(200, "<!doctype html><html><title>Just a moment...</title></html>")
    ).toBe(true);
    expect(isBlockedResponse(200, '{"seats":[]}')).toBe(false);
  });
});

describe("Row, range, and consecutive clustering filters", () => {
  it("normalizes target rows cleanly", () => {
    expect(normalizeTargetRows("d, E ; f")).toEqual(["D", "E", "F"]);
    expect(normalizeTargetRows(["d,e", "E", "f"])).toEqual(["D", "E", "F"]);
  });

  it("handles both ASCII hyphen (-) and en-dash (–) in seat ranges", () => {
    expect(parseSeatRange("1-12")).toEqual({ start: 1, end: 12 });
    expect(parseSeatRange("1–12")).toEqual({ start: 1, end: 12 });
    expect(parseSeatRange("G5–G10")).toEqual({ row: "G", start: 5, end: 10 });
    expect(parseSeatRange("g5 - g10")).toEqual({ row: "G", start: 5, end: 10 });
    expect(parseSeatRange("D8")).toEqual({ row: "D", start: 8, end: 8 });
  });

  it("filters seats by row and range", () => {
    expect(seatMatchesFilters("D5", { targetRows: ["D", "E"], seatRange: "1–12" })).toBe(true);
    expect(seatMatchesFilters("F5", { targetRows: ["D", "E"], seatRange: "1–12" })).toBe(false);
    expect(seatMatchesFilters("G4", { seatRange: "G5–G10" })).toBe(false);
    expect(seatMatchesFilters("G7", { seatRange: "G5–G10" })).toBe(true);
  });

  it("builds consecutive seat clusters per row respecting minConsecutive", () => {
    const clusters = buildConsecutiveClusters(
      ["D6", "D4", "D5", "D9", "E2", "E3"],
      "NEWLY_UNBLOCKED_ROW",
      2
    );
    expect(clusters).toEqual([
      {
        row: "D",
        seatIds: ["D4", "D5", "D6"],
        label: "D4–D6",
        count: 3,
        reason: "NEWLY_UNBLOCKED_ROW",
      },
      {
        row: "E",
        seatIds: ["E2", "E3"],
        label: "E2–E3",
        count: 2,
        reason: "NEWLY_UNBLOCKED_ROW",
      },
    ]);
  });
});

describe("Seat diff engine (NEWLY_UNBLOCKED_ROW & HOLD_RELEASED)", () => {
  it("detects NEWLY_UNBLOCKED_ROW when blocked or absent seats open", () => {
    const prev: SeatStatesMap = {
      D4: "blocked",
      D5: "blocked",
      D6: "booked",
    };
    const curr: SeatStatesMap = {
      D4: "available",
      D5: "available",
      D6: "booked",
      D7: "available", // absent -> available
    };

    const diff = computeSeatDiff({
      previousStates: prev,
      previousHistory: null,
      currentStates: curr,
      filters: { targetRows: ["D"], minConsecutive: 2 },
    });

    expect(diff.triggerReason).toBe("NEWLY_UNBLOCKED_ROW");
    expect(diff.newlyUnblockedSeats).toEqual(["D4", "D5"]);
    expect(diff.holdReleasedSeats).toEqual([]);
    expect(diff.clusters[0].label).toBe("D4–D5");
  });

  it("detects HOLD_RELEASED (~10-min drop) for available -> held/booked -> available", () => {
    const t0 = new Date("2026-12-21T14:00:00Z");
    const t1 = new Date("2026-12-21T14:02:00Z");
    const t2 = new Date("2026-12-21T14:12:00Z");

    // Poll 0: seat E5, E6 are available
    const step0 = computeSeatDiff({
      previousStates: null,
      previousHistory: null,
      currentStates: { E5: "available", E6: "available" },
      now: t0,
    });
    expect(step0.triggerReason).toBeNull();

    // Poll 1: user puts E5, E6 in checkout hold
    const step1 = computeSeatDiff({
      previousStates: { E5: "available", E6: "available" },
      previousHistory: step0.updatedHistory,
      currentStates: { E5: "held", E6: "held" },
      now: t1,
    });
    expect(step1.triggerReason).toBeNull();

    // Poll 2: checkout times out, E5, E6 become available again
    const step2 = computeSeatDiff({
      previousStates: { E5: "held", E6: "held" },
      previousHistory: step1.updatedHistory,
      currentStates: { E5: "available", E6: "available" },
      filters: { targetRows: ["E"], minConsecutive: 2, watchHolds: true },
      now: t2,
    });
    expect(step2.triggerReason).toBe("HOLD_RELEASED");
    expect(step2.holdReleasedSeats).toEqual(["E5", "E6"]);
    expect(step2.clusters[0].label).toBe("E5–E6");

    // Respect watchHolds: false
    const suppressed = computeSeatDiff({
      previousStates: { E5: "held", E6: "held" },
      previousHistory: step1.updatedHistory,
      currentStates: { E5: "available", E6: "available" },
      filters: { targetRows: ["E"], minConsecutive: 2, watchHolds: false },
      now: t2,
    });
    expect(suppressed.triggerReason).toBeNull();
  });

  it("simulation generator produces both NEWLY_UNBLOCKED_ROW and HOLD_RELEASED", () => {
    const { baselineStates, baselineHistory, transitionedStates } =
      buildSimulationSnapshots({
        targetRows: ["D", "E"],
        seatRange: "4–10",
        minConsecutive: 2,
        watchHolds: true,
      });

    const diff = computeSeatDiff({
      previousStates: baselineStates,
      previousHistory: baselineHistory as AvailableHistoryMap,
      currentStates: transitionedStates,
      filters: {
        targetRows: ["D", "E"],
        seatRange: "4–10",
        minConsecutive: 2,
        watchHolds: true,
      },
    });

    expect(diff.triggerReason).toBe("MIXED");
    expect(diff.newlyUnblockedSeats.length).toBeGreaterThanOrEqual(2);
    expect(diff.holdReleasedSeats.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Cooldown & re-release deduplication", () => {
  it("suppresses duplicate alerts within 15 minutes for consecutive polls", () => {
    const now = new Date("2026-12-21T15:00:00Z");
    const sentAt = new Date(now.getTime() - 5 * 60 * 1000);
    const dedupeKey = buildDedupeKey("w1", ["D4", "D5"], "NEWLY_UNBLOCKED_ROW");

    const decision = shouldSendAlert({
      recentLogs: [
        {
          dedupeKey,
          seatIds: ["D4", "D5"],
          triggerReason: "NEWLY_UNBLOCKED_ROW",
          sentAt,
          cooldownUntil: new Date(sentAt.getTime() + ALERT_COOLDOWN_MS),
        },
      ],
      watchId: "w1",
      matchedSeats: ["D4", "D5"],
      triggerReason: "NEWLY_UNBLOCKED_ROW",
      hasGenuineHoldRelease: false,
      now,
    });

    expect(decision.send).toBe(false);
    expect(decision.reason).toContain("15-min cooldown");
  });

  it("allows immediate fresh alert for genuine HOLD_RELEASED outside 60s race guard", () => {
    const now = new Date("2026-12-21T15:00:00Z");
    const twoMinAgo = new Date(now.getTime() - 2 * 60 * 1000);
    const dedupeKey = buildDedupeKey("w1", ["E5", "E6"], "HOLD_RELEASED");

    const allowed = shouldSendAlert({
      recentLogs: [
        {
          dedupeKey,
          seatIds: ["E5", "E6"],
          triggerReason: "HOLD_RELEASED",
          sentAt: twoMinAgo,
          cooldownUntil: new Date(twoMinAgo.getTime() + ALERT_COOLDOWN_MS),
        },
      ],
      watchId: "w1",
      matchedSeats: ["E5", "E6"],
      triggerReason: "HOLD_RELEASED",
      hasGenuineHoldRelease: true,
      now,
    });
    expect(allowed.send).toBe(true);

    // Inside 60s race window -> still suppressed
    const thirtySecAgo = new Date(now.getTime() - 30 * 1000);
    expect(HOLD_RELEASE_RACE_GUARD_MS).toBe(60_000);
    const guarded = shouldSendAlert({
      recentLogs: [
        {
          dedupeKey,
          seatIds: ["E5", "E6"],
          triggerReason: "HOLD_RELEASED",
          sentAt: thirtySecAgo,
          cooldownUntil: new Date(thirtySecAgo.getTime() + ALERT_COOLDOWN_MS),
        },
      ],
      watchId: "w1",
      matchedSeats: ["E5", "E6"],
      triggerReason: "HOLD_RELEASED",
      hasGenuineHoldRelease: true,
      now,
    });
    expect(guarded.send).toBe(false);
    expect(guarded.reason).toContain("60s race guard");
  });
});

describe("Email subject formatting", () => {
  it("matches the required subject format", () => {
    expect(
      buildSeatOpenedSubject({
        exactSeats: "D4–D5, E5–E6",
        movieTitle: "Pushpa 2",
        venueName: "AMB Cinemas",
        timeIST: "07:30 PM",
      })
    ).toBe("Seat Opened: D4–D5, E5–E6 — Pushpa 2 (AMB Cinemas, 07:30 PM)");
  });
});
