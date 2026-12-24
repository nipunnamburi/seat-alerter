import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyMovieWindow,
  getThirdWeekendExpiryIST,
  splitAndSortMovieOptions,
} from "./movie-window";

describe("getThirdWeekendExpiryIST (strictly anchored to releaseDate)", () => {
  it("expires Friday release after 3rd weekend on Monday 00:00:00 IST", () => {
    // Friday Dec 4, 2026 05:30 IST
    const releaseDate = new Date("2026-12-04T00:00:00.000Z");
    const expiry = getThirdWeekendExpiryIST(releaseDate);
    // Weekend 1: Dec 4-6, Weekend 2: Dec 11-13, Weekend 3: Dec 18-20
    // Cutoff: Mon Dec 21, 2026 00:00:00 IST (Dec 20, 2026 18:30:00 UTC)
    assert.equal(expiry.toISOString(), "2026-12-20T18:30:00.000Z");
  });

  it("handles Thursday release vs Friday release identically (anchored to opening Friday)", () => {
    const thursday = new Date("2026-12-03T10:00:00.000Z"); // Thu Dec 3 IST
    const friday = new Date("2026-12-04T00:00:00.000Z"); // Fri Dec 4 IST
    assert.equal(
      getThirdWeekendExpiryIST(thursday).toISOString(),
      getThirdWeekendExpiryIST(friday).toISOString()
    );
    assert.equal(
      getThirdWeekendExpiryIST(thursday).toISOString(),
      "2026-12-20T18:30:00.000Z"
    );
  });
});

describe("classifyMovieWindow", () => {
  it("expires a Friday release added 10 days late based on releaseDate, NOT createdAt", () => {
    const releaseDate = new Date("2026-12-04T00:00:00.000Z"); // Fri Dec 4
    const addedLate = new Date("2026-12-14T00:00:00.000Z"); // Mon Dec 14 (10 days late)
    // Mon Dec 21, 2026 00:00:00 IST
    const afterThirdWeekend = new Date("2026-12-20T18:30:00.000Z");

    const result = classifyMovieWindow(
      {
        releaseDate,
        createdAt: addedLate,
        firstSeenAt: addedLate,
        activeTheatreCount: 20,
      },
      afterThirdWeekend
    );

    assert.equal(result.bucket, "EXPIRED");
    assert.equal(result.expiresAt?.toISOString(), "2026-12-20T18:30:00.000Z");
    assert.equal(result.needsReleaseDate, false);
  });

  it("keeps upcoming movie with 0 active theatres in UPCOMING", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    const result = classifyMovieWindow(
      {
        releaseDate: new Date("2026-12-25T00:00:00.000Z"),
        activeTheatreCount: 0,
        bookingStatus: "COMING_SOON",
      },
      now
    );

    assert.equal(result.bucket, "UPCOMING");
    assert.equal(result.needsReleaseDate, false);
    assert.equal(result.endsThisWeekend, false);
  });

  it("transitions movie from UPCOMING to IN_THEATERS on release day in IST", () => {
    const releaseDate = new Date("2026-12-25T00:00:00.000Z"); // Fri Dec 25, 05:30 IST

    // Thursday Dec 24, 23:59:59 IST
    const nightBefore = new Date("2026-12-24T18:29:59.000Z");
    assert.equal(
      classifyMovieWindow({ releaseDate }, nightBefore).bucket,
      "UPCOMING"
    );

    // Friday Dec 25, 00:00:00 IST
    const releaseMorningIST = new Date("2026-12-24T18:30:00.000Z");
    assert.equal(
      classifyMovieWindow({ releaseDate }, releaseMorningIST).bucket,
      "IN_THEATERS"
    );
  });

  it("marks movie EXPIRED at Monday 00:00 IST after Weekend 3 and endsThisWeekend just before", () => {
    const releaseDate = new Date("2026-12-04T00:00:00.000Z"); // Fri Dec 4
    const sundayNightIST = new Date("2026-12-20T18:29:59.000Z"); // Sun Dec 20, 23:59:59 IST
    const mondayMidnightIST = new Date("2026-12-20T18:30:00.000Z"); // Mon Dec 21, 00:00:00 IST

    const before = classifyMovieWindow({ releaseDate }, sundayNightIST);
    assert.equal(before.bucket, "IN_THEATERS");
    assert.equal(before.endsThisWeekend, true);

    const after = classifyMovieWindow({ releaseDate }, mondayMidnightIST);
    assert.equal(after.bucket, "EXPIRED");
  });

  it("flags movies missing releaseDate with needsReleaseDate and avoids dumping COMING_SOON into Released", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    const result = classifyMovieWindow(
      {
        releaseDate: null,
        firstSeenAt: new Date("2026-12-18T00:00:00.000Z"),
        bookingStatus: "COMING_SOON",
      },
      now
    );

    assert.equal(result.bucket, "UPCOMING");
    assert.equal(result.needsReleaseDate, true);
  });

  it("pins keepActiveOverride = true in IN_THEATERS even when expired", () => {
    const result = classifyMovieWindow(
      {
        releaseDate: new Date("2026-10-01T00:00:00.000Z"),
        archivedAt: new Date("2026-10-25T00:00:00.000Z"),
        keepActiveOverride: true,
      },
      new Date("2026-12-19T12:00:00.000Z")
    );

    assert.equal(result.bucket, "IN_THEATERS");
  });

  it("splits and sorts released (newest first) and upcoming (soonest first) while excluding expired", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    const { releasedMovies, upcomingMovies, expiredIds } = splitAndSortMovieOptions(
      [
        { id: "old", releaseDate: "2026-11-01T00:00:00.000Z", bookingStatus: "Bookings Open" },
        { id: "rel-older", releaseDate: "2026-12-04T00:00:00.000Z", bookingStatus: "Bookings Open" },
        { id: "rel-newer", releaseDate: "2026-12-18T00:00:00.000Z", bookingStatus: "Bookings Open" },
        { id: "up-later", releaseDate: "2027-01-15T00:00:00.000Z", bookingStatus: "Upcoming" },
        { id: "up-sooner", releaseDate: "2026-12-25T00:00:00.000Z", bookingStatus: "Upcoming" },
      ],
      now
    );

    assert.deepEqual(expiredIds, ["old"]);
    assert.deepEqual(
      releasedMovies.map((m) => m.id),
      ["rel-newer", "rel-older"]
    );
    assert.deepEqual(
      upcomingMovies.map((m) => m.id),
      ["up-sooner", "up-later"]
    );
  });
});
