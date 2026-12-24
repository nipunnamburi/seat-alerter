import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ARCHIVE_REASON_LOW_THEATRE_COUNT,
  ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
  computeMovieSweepPlan,
  getMinActiveTheatres,
  getThirdWeekendExpiryIST,
  isMovieEligible,
} from "./movie-expiry";

describe("getThirdWeekendExpiryIST", () => {
  it("anchors Friday release (Day 0) to Monday 00:00:00 IST after Weekend 3 (Day 17)", () => {
    // Friday Dec 4, 2026 05:30 IST
    const release = new Date("2026-12-04T00:00:00.000Z");
    const expiry = getThirdWeekendExpiryIST(release);
    // Weekend 1: Dec 4-6, Weekend 2: Dec 11-13, Weekend 3: Dec 18-20
    // Cutoff: Monday Dec 21, 2026 00:00:00 IST == Sunday Dec 20, 2026 18:30:00 UTC
    assert.equal(expiry.toISOString(), "2026-12-20T18:30:00.000Z");
  });

  it("anchors Thursday release to the next-day Friday in IST", () => {
    // Thursday Dec 3, 2026 15:30 IST
    const release = new Date("2026-12-03T10:00:00.000Z");
    const expiry = getThirdWeekendExpiryIST(release);
    assert.equal(expiry.toISOString(), "2026-12-20T18:30:00.000Z");
  });

  it("anchors Wednesday release to the first Friday on or after releaseDate in IST", () => {
    // Wednesday Dec 2, 2026 05:30 IST
    const release = new Date("2026-12-02T00:00:00.000Z");
    const expiry = getThirdWeekendExpiryIST(release);
    assert.equal(expiry.toISOString(), "2026-12-20T18:30:00.000Z");
  });

  it("respects IST day rollover for late UTC Wednesday (Thursday 00:30 IST)", () => {
    // 2026-12-02T19:00:00Z is Thursday Dec 3, 2026 00:30 IST -> still anchors to Friday Dec 4
    const release = new Date("2026-12-02T19:00:00.000Z");
    const expiry = getThirdWeekendExpiryIST(release);
    assert.equal(expiry.toISOString(), "2026-12-20T18:30:00.000Z");
  });

  it("anchors Saturday release to the following Friday in IST", () => {
    // Saturday Dec 5, 2026 05:30 IST -> anchor Friday Dec 11 -> cutoff Monday Dec 28 00:00 IST
    const release = new Date("2026-12-05T00:00:00.000Z");
    const expiry = getThirdWeekendExpiryIST(release);
    assert.equal(expiry.toISOString(), "2026-12-27T18:30:00.000Z");
  });
});

describe("isMovieEligible", () => {
  it("keeps upcoming movies eligible even with zero active theatres", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    const result = isMovieEligible(
      {
        releaseDate: new Date("2026-12-25T00:00:00.000Z"),
        activeTheatreCount: 0,
        archivedAt: null,
        keepActiveOverride: false,
      },
      now,
      3
    );
    assert.deepEqual(result, { eligible: true });
  });

  it("keeps movies eligible before 3rd weekend expiry when activeTheatreCount >= minTheatres", () => {
    const release = new Date("2026-12-04T00:00:00.000Z");
    const justBeforeCutoff = new Date("2026-12-20T18:29:59.000Z"); // Sun 23:59:59 IST
    const result = isMovieEligible(
      {
        releaseDate: release,
        activeTheatreCount: 3,
        archivedAt: null,
      },
      justBeforeCutoff,
      3
    );
    assert.deepEqual(result, { eligible: true });
  });

  it("expires movie at Monday 00:00:00 IST after Weekend 3 even with high theatre count", () => {
    const release = new Date("2026-12-04T00:00:00.000Z");
    const atCutoff = new Date("2026-12-20T18:30:00.000Z"); // Mon 00:00:00 IST
    const result = isMovieEligible(
      {
        releaseDate: release,
        activeTheatreCount: 25,
        archivedAt: null,
      },
      atCutoff,
      3
    );
    assert.deepEqual(result, {
      eligible: false,
      reason: ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
    });
  });

  it("marks movie ineligible with LOW_THEATRE_COUNT before expiry when below threshold", () => {
    const release = new Date("2026-12-11T00:00:00.000Z");
    const now = new Date("2026-12-19T12:00:00.000Z");
    const result = isMovieEligible(
      {
        releaseDate: release,
        activeTheatreCount: 2,
        archivedAt: null,
      },
      now,
      3
    );
    assert.deepEqual(result, {
      eligible: false,
      reason: ARCHIVE_REASON_LOW_THEATRE_COUNT,
    });
  });

  it("falls back to firstSeenAt when releaseDate is null", () => {
    // First seen Friday Dec 4 -> expires Monday Dec 21 00:00 IST (Dec 20 18:30 UTC)
    const firstSeenAt = new Date("2026-12-04T00:00:00.000Z");
    const afterExpiry = new Date("2026-12-21T00:00:00.000Z");
    const expired = isMovieEligible(
      {
        releaseDate: null,
        firstSeenAt,
        activeTheatreCount: 10,
        archivedAt: null,
      },
      afterExpiry,
      3
    );
    assert.deepEqual(expired, {
      eligible: false,
      reason: ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
    });
  });

  it("always keeps keepActiveOverride = true eligible even when expired and archived", () => {
    const now = new Date("2026-12-25T12:00:00.000Z");
    const result = isMovieEligible(
      {
        releaseDate: new Date("2026-11-01T00:00:00.000Z"),
        activeTheatreCount: 0,
        archivedAt: new Date("2026-11-20T00:00:00.000Z"),
        archiveReason: ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
        keepActiveOverride: true,
      },
      now,
      3
    );
    assert.deepEqual(result, { eligible: true });
  });

  it("returns archived movie as ineligible when override is false", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    const result = isMovieEligible(
      {
        releaseDate: new Date("2026-12-25T00:00:00.000Z"),
        activeTheatreCount: 10,
        archivedAt: new Date("2026-12-18T00:00:00.000Z"),
        archiveReason: ARCHIVE_REASON_LOW_THEATRE_COUNT,
        keepActiveOverride: false,
      },
      now,
      3
    );
    assert.deepEqual(result, {
      eligible: false,
      reason: ARCHIVE_REASON_LOW_THEATRE_COUNT,
    });
  });
});

describe("getMinActiveTheatres & computeMovieSweepPlan", () => {
  it("defaults MIN_ACTIVE_THEATRES to 3 and parses valid integers", () => {
    assert.equal(getMinActiveTheatres(undefined), 3);
    assert.equal(getMinActiveTheatres(""), 3);
    assert.equal(getMinActiveTheatres("abc"), 3);
    assert.equal(getMinActiveTheatres("-1"), 3);
    assert.equal(getMinActiveTheatres("5"), 5);
    assert.equal(getMinActiveTheatres("0"), 0);
  });

  it("plans backfills, 3rd-weekend archives, and reactivations cleanly", () => {
    const now = new Date("2026-12-21T00:00:00.000Z");
    const plan = computeMovieSweepPlan(
      [
        {
          id: "expired",
          releaseDate: new Date("2026-12-04T00:00:00.000Z"),
          activeTheatreCount: 10,
          archivedAt: null,
          expiresAt: null,
        },
        {
          id: "within-window-unpolled",
          releaseDate: new Date("2026-12-18T00:00:00.000Z"),
          activeTheatreCount: 0,
          archivedAt: null,
          expiresAt: null,
        },
        {
          id: "override-archived",
          releaseDate: new Date("2026-11-01T00:00:00.000Z"),
          activeTheatreCount: 0,
          archivedAt: new Date("2026-12-01T00:00:00.000Z"),
          archiveReason: ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
          keepActiveOverride: true,
        },
        {
          id: "legacy-low-count-in-window",
          releaseDate: new Date("2026-12-18T00:00:00.000Z"),
          activeTheatreCount: 0,
          archivedAt: new Date("2026-12-19T00:00:00.000Z"),
          archiveReason: ARCHIVE_REASON_LOW_THEATRE_COUNT,
          keepActiveOverride: false,
        },
        {
          id: "still-expired-rerelease-no-override",
          releaseDate: new Date("2025-01-01T00:00:00.000Z"),
          activeTheatreCount: 6,
          archivedAt: new Date("2025-02-01T00:00:00.000Z"),
          archiveReason: ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED,
          keepActiveOverride: false,
        },
      ],
      now,
      3
    );

    assert.deepEqual(plan.summary, {
      scanned: 5,
      archived: 1,
      reactivated: 2,
      skippedOverrides: 1,
    });
    assert.equal(plan.expiresAtUpdates.length, 4);
    assert.deepEqual(plan.reactivateIds.sort(), [
      "legacy-low-count-in-window",
      "override-archived",
    ]);
    assert.deepEqual(
      plan.archiveUpdates.find((g) => g.reason === ARCHIVE_REASON_THIRD_WEEKEND_EXPIRED)?.ids,
      ["expired"]
    );
  });
});
