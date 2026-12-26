import { z } from "zod";

const cityFeaturesSchema = z.object({
  district: z.boolean(),
  bookmyshow: z.boolean(),
}).strict();

export const settingsSchema = z.object({
  cities: z.object({
    hyderabad: cityFeaturesSchema,
    bengaluru: cityFeaturesSchema,
  }).strict(),
  seatWatch: z.boolean(),
  ott: z.boolean(),
  maintenance: z.boolean(),
  maintenanceMessage: z.string().trim().min(1).max(240),
}).strict();

export type SiteSettings = z.infer<typeof settingsSchema>;
export const defaultSettings: SiteSettings = {
  cities: {
    hyderabad: { district: true, bookmyshow: false },
    bengaluru: { district: false, bookmyshow: false },
  },
  seatWatch: true,
  ott: true,
  maintenance: false,
  maintenanceMessage: "We’re making a few improvements. Please check back soon.",
};

// Preserve settings saved by the previous dashboard on the first read.
export function parseStoredSettings(stored: unknown): SiteSettings {
  if (!stored || typeof stored !== "object" || "cities" in stored)
    return settingsSchema.parse(stored);
  const legacy = stored as Record<string, unknown>;
  return settingsSchema.parse({
    cities: {
      hyderabad: { district: legacy.district, bookmyshow: legacy.bookmyshow },
      bengaluru: {
        district: Boolean(legacy.district && legacy.bengaluru),
        bookmyshow: Boolean(legacy.bookmyshow && legacy.bengaluru),
      },
    },
    seatWatch: legacy.seatWatch,
    ott: legacy.ott,
    maintenance: legacy.maintenance,
    maintenanceMessage: legacy.maintenanceMessage,
  });
}
