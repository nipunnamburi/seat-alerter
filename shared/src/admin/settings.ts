import { z } from "zod";

export const settingsSchema = z.object({
  district: z.boolean(),
  bengaluru: z.literal(false),
  bookmyshow: z.literal(false),
  seatWatch: z.boolean(),
  ott: z.boolean(),
  maintenance: z.boolean(),
  maintenanceMessage: z.string().trim().min(1).max(240),
}).strict();

export type SiteSettings = z.infer<typeof settingsSchema>;
export const defaultSettings: SiteSettings = {
  district: true,
  bengaluru: false,
  bookmyshow: false,
  seatWatch: true,
  ott: true,
  maintenance: false,
  maintenanceMessage: "We’re making a few improvements. Please check back soon.",
};
