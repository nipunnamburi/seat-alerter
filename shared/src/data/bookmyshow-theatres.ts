import { ANY_THEATRE_ID } from "@/shared/data/district-theatres";
import {
  BMS_HYDERABAD_VENUES,
  detectLocality,
  detectVenueType,
  extractFormatTags,
  toBmsNormalizedName,
  toBmsVenueCode,
} from "@/shared/lib/providers/bookmyshow/theatre-mapper";
import type { TheatreLocality, TheatreOption } from "@/shared/types/alert";

export const BOOKMYSHOW_LOCALITIES: {
  id: Exclude<TheatreLocality, "ALL">;
  label: string;
}[] = [
  { id: "SIGNATURE", label: "Signature & Flagship Multiplexes" },
  { id: "PVR", label: "PVR Cinemas" },
  { id: "INOX", label: "INOX" },
  { id: "CINEPOLIS", label: "Cinépolis" },
  { id: "ASIAN_SVC", label: "Asian & SVC Cinemas" },
  { id: "MIRAJ", label: "Miraj Cinemas" },
  { id: "MYTHRI", label: "Mythri Theatres" },
  { id: "MOVIETIME_ROONGTA", label: "Movietime, MovieMax & Roongta Cinemas" },
  { id: "SINGLE_SCREEN", label: "Single Screens & Iconic 70MM Theatres" },
];

export const BMS_ANY_THEATRE_OPTION: TheatreOption = {
  id: ANY_THEATRE_ID,
  name: "Any Theatre",
  area: "All BookMyShow Cinemas in Hyderabad",
  locality: "ALL",
  localityLabel: "All Theatres",
  venueType: "ANY",
  formatTags: ["PCX", "Dolby Atmos", "4DX", "PXL", "EPIQ", "4K Laser", "70MM"],
  keywords: [],
};

export const BOOKMYSHOW_THEATRES: TheatreOption[] = BMS_HYDERABAD_VENUES.map(
  (venue) => {
    const venueCode = venue.bmsVenueCode || toBmsVenueCode(venue.name);
    const normalizedName = toBmsNormalizedName(venue.name);
    const { locality, localityLabel } = detectLocality(venue.name);
    const venueType = detectVenueType(venue.name, locality);
    const formatTags =
      venue.formatTags && venue.formatTags.length > 0
        ? venue.formatTags
        : extractFormatTags(venue.name);
    const keywords = Array.from(
      new Set([
        venueCode,
        venue.areaOrLocality.toLowerCase(),
        ...normalizedName.split(" ").filter((w) => w.length >= 3),
      ])
    );

    return {
      id: venueCode,
      name: venue.name,
      area: venue.areaOrLocality,
      locality,
      localityLabel,
      venueType,
      formatTags,
      keywords,
    };
  }
);
