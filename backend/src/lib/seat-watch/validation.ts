import { z } from "seat-watch-zod";
import { sourcePlatform } from "@/shared/seat-watch/source-url";
import { normalizeTargetRows } from "@/shared/seat-watch/diff";

export const createSeatWatchSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  platform: z.enum(["district", "bookmyshow"]),
  city: z.enum(["hyderabad", "bengaluru"]),
  sourceUrl: z
    .string()
    .trim()
    .url("Paste a valid District or BookMyShow URL.").refine(u => !!sourcePlatform(u), "Use an HTTPS District or BookMyShow URL."),
  movieTitle: z.string().trim().min(1, "Movie title is required.").max(180),
  language: z.string().trim().max(60).optional().nullable(),
  venueName: z.string().trim().min(1, "Theatre / venue is required.").max(180),
  screen: z.string().trim().max(80).optional().nullable(),
  showDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Show date must be YYYY-MM-DD."),
  showTimeIst: z.string().trim().min(3, "Showtime (IST) is required.").max(30),
  targetRows: z
    .union([z.array(z.string()), z.string()])
    .optional()
    .transform((val) => normalizeTargetRows(val)),
  targetSeats: z.array(z.string().regex(/^(?:[A-Z0-9_]+::)?[A-Z]{1,3}\d{1,3}$/)).max(2000).optional(),
  seatRange: z.string().trim().max(40).optional().nullable(),
  minConsecutive: z.coerce.number().int().min(1).max(20).default(1),
  watchHolds: z.boolean().default(true),
  initialSnapshot: z.object({
    capturedAt: z.string().datetime(),
    movieTitle:z.string().max(180).optional(),language:z.string().max(60).optional(),showDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),showTimeIst:z.string().max(30).optional(),venueName:z.string().max(180).optional(),screen:z.string().max(80).optional(),
    seatStates: z.record(z.string().regex(/^(?:[A-Z0-9_]+::)?[A-Z]{1,3}\d{1,3}$/), z.enum(["available", "booked", "held", "blocked"])).refine(v=>Object.keys(v).length > 0 && Object.keys(v).length <= 10000),
  }).optional(),
});

export const updateSeatWatchSchema = z.object({
  email: z.string().trim().email("Valid email required for verification."),
  isActive: z.boolean().optional(),
  lastStatus: z
    .enum(["WATCHING", "SEAT_MATCHED", "ERROR_BLOCKED", "EXPIRED", "PAUSED"])
    .optional(),
  targetRows: z
    .union([z.array(z.string()), z.string()])
    .optional()
    .transform((val) => (val === undefined ? undefined : normalizeTargetRows(val))),
  targetSeats: z.array(z.string().regex(/^(?:[A-Z0-9_]+::)?[A-Z]{1,3}\d{1,3}$/)).max(2000).optional(),
  seatRange: z.string().trim().max(40).optional().nullable(),
  minConsecutive: z.coerce.number().int().min(1).max(20).optional(),
  watchHolds: z.boolean().optional(),
  screen: z.string().trim().max(80).optional().nullable(),
  showDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  showTimeIst: z.string().trim().min(3).max(30).optional(),
});

export const seatStateEnum = z.enum(["available", "booked", "held", "blocked"]);

export const ingestSeatSnapshotSchema = z.object({
  watchId: z.string().trim().optional(),
  email: z.string().trim().email().optional(),
  platform: z.enum(["district", "bookmyshow"]).optional(),
  city: z.enum(["hyderabad", "bengaluru"]).optional(),
  sourceUrl: z.string().trim().url().refine(u => !!sourcePlatform(u)).optional(),
  movieTitle: z.string().trim().optional(),
  language: z.string().trim().optional().nullable(),
  venueName: z.string().trim().optional(),
  screen: z.string().trim().optional().nullable(),
  showDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  showTimeIst: z.string().trim().optional(),
  seatStates: z
    .record(z.string().regex(/^(?:[A-Z0-9_]+::)?[A-Z]{1,3}\d{1,3}$/), seatStateEnum)
    .refine((obj) => Object.keys(obj).length > 0 && Object.keys(obj).length <= 10000, {
      message: "seatStates must include at least one seat.",
    }),
  capturedAt: z.string().datetime().optional(),
});
