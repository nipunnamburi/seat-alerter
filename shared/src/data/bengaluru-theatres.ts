import { ANY_THEATRE_ID } from "@/shared/data/district-theatres";
import type { TheatreLocality, TheatreOption, TheatreVenueType } from "@/shared/types/alert";

export const BLR_ANY_THEATRE_OPTION: TheatreOption = {
  id: ANY_THEATRE_ID,
  city: "bengaluru",
  name: "Any Theatre",
  area: "All Cinemas in Bengaluru",
  locality: "ALL",
  localityLabel: "All Theatres",
  venueType: "ANY",
  formatTags: ["IMAX", "4DX", "PXL", "Insignia", "ONYX LED", "4K Laser", "Dolby Atmos"],
  keywords: [],
};

interface RawBengaluruVenue {
  name: string;
  area: string;
  venueType: TheatreVenueType;
  formatTags?: string[];
  latitude?: number | null;
  longitude?: number | null;
}

function toVenueSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function toNormalizedName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectBlrLocality(name: string): {
  locality: Exclude<TheatreLocality, "ALL">;
  localityLabel: string;
} {
  const lower = name.toLowerCase();
  if (lower.startsWith("amb ") || lower.startsWith("newfangled ") || lower.startsWith("cinephile ")) {
    return { locality: "SIGNATURE", localityLabel: "Signature & Flagship Multiplexes" };
  }
  if (lower.startsWith("pvr")) {
    return { locality: "PVR", localityLabel: "PVR Cinemas" };
  }
  if (lower.startsWith("inox")) {
    return { locality: "INOX", localityLabel: "INOX" };
  }
  if (lower.startsWith("cinepolis")) {
    return { locality: "CINEPOLIS", localityLabel: "Cinépolis" };
  }
  if (lower.startsWith("miraj ")) {
    return { locality: "MIRAJ", localityLabel: "Miraj Cinemas" };
  }
  if (lower.includes("movietime")) {
    return { locality: "MOVIETIME_ROONGTA", localityLabel: "Movietime, MovieMax & Roongta Cinemas" };
  }
  return { locality: "SINGLE_SCREEN", localityLabel: "Single Screens & Independent Cinemas" };
}

function deriveBlrFormatTags(name: string, override?: string[]): string[] {
  if (override && override.length > 0) return override;
  const lower = name.toLowerCase();
  const tags: string[] = [];
  if (lower.includes("imax")) tags.push("IMAX");
  if (lower.includes("onyx")) tags.push("ONYX LED");
  if (lower.includes("4dx")) tags.push("4DX");
  if (lower.includes("pxl")) tags.push("PXL");
  if (lower.includes("luxe")) tags.push("LUXE");
  if (lower.includes("rgb laser") || lower.includes("true rgb")) tags.push("RGB Laser");
  if (lower.includes("4k")) tags.push("4K");
  else if (lower.includes("2k")) tags.push("2K");
  if (lower.includes("3d")) tags.push("3D");
  if (lower.includes("atmos")) tags.push("Dolby Atmos");
  else if (lower.includes("dolby 11.5")) tags.push("Dolby 11.5");
  else if (lower.includes("dolby 7.1") || lower.includes("7.1 dolby")) tags.push("Dolby 7.1");
  else if (lower.includes("dolby")) tags.push("Dolby Digital");
  if (tags.length === 0) tags.push("Digital");
  return tags;
}

function buildBlrOptions(rows: RawBengaluruVenue[]): TheatreOption[] {
  return rows.map((row) => {
    const id = toVenueSlug(row.name);
    const { locality, localityLabel } = detectBlrLocality(row.name);
    const formatTags = deriveBlrFormatTags(row.name, row.formatTags);
    const normalized = toNormalizedName(row.name);
    const keywords = Array.from(
      new Set([
        id,
        row.area.toLowerCase(),
        ...normalized.split(" ").filter((w) => w.length >= 3),
      ])
    );

    return {
      id,
      city: "bengaluru",
      name: row.name,
      area: row.area,
      locality,
      localityLabel,
      venueType: row.venueType,
      formatTags,
      keywords,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
    };
  });
}

/**
 * Exact verified District (Bengaluru) cinema display names from
 * `district.in/movies/cinemas-in-bengaluru` & `ticketnew-cinemas-in-bengaluru`.
 * Original spelling, casing, punctuation, and quirks are preserved verbatim.
 */
const RAW_BENGALURU_DISTRICT_VENUES: RawBengaluruVenue[] = [
  // Multiplexes (27)
  { name: "Cinepolis Orion Avenue Mall, Banaswadi, Bengaluru", area: "Banaswadi", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.0056, longitude: 77.6383 },
  { name: "Cinepolis Lulu Global Mall, Bengaluru, Bengaluru", area: "Rajajinagar", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9718, longitude: 77.5624 },
  { name: "Cinepolis VIP Lulu Global Mall, Rajajinagar, Bengaluru", area: "Rajajinagar", venueType: "MULTIPLEX", formatTags: ["VIP", "Recliners", "Dolby Atmos"], latitude: 12.9718, longitude: 77.5624 },
  { name: "Cinepolis ETA Namma Mall, Binny Pete, Bengaluru", area: "Binnypet", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9708, longitude: 77.5608 },
  { name: "Cinepolis Nexus Shantiniketan, Thigalarapalya, Bengaluru", area: "Whitefield / Thigalarapalya", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9896, longitude: 77.7281 },
  { name: "INOX Garuda Mall, Magrath Road, Bengaluru", area: "Magrath Road / MG Road", venueType: "MULTIPLEX", formatTags: ["Insignia", "Dolby Atmos"], latitude: 12.9702, longitude: 77.6099 },
  { name: "INOX Lido Mall, Ulsoor, Bengaluru", area: "Ulsoor / MG Road", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9735, longitude: 77.6203 },
  { name: "INOX Mantri Square, Malleshwaram, Bengaluru", area: "Malleshwaram", venueType: "MULTIPLEX", formatTags: ["4K Laser", "Dolby Atmos"], latitude: 12.9913, longitude: 77.5712 },
  { name: "INOX Shree Garuda Swagath Mall, Jayanagar, Bengaluru", area: "Jayanagar", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9279, longitude: 77.5938 },
  { name: "INOX Brookefield Mall, Kundalahalli, Bengaluru", area: "Kundalahalli / Brookefield", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9665, longitude: 77.7176 },
  { name: "INOX Central Mantri Junction, JP Nagar, Bengaluru", area: "JP Nagar", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9173, longitude: 77.5866 },
  { name: "INOX Megaplex Mall of Asia, Byatarayanapura, Bengaluru", area: "Hebbal / Byatarayanapura", venueType: "MULTIPLEX", formatTags: ["IMAX", "Insignia", "4DX", "Dolby Atmos"], latitude: 13.0706, longitude: 77.5919 },
  { name: "INOX M5 Ecity, Bengaluru", area: "Electronic City", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.8452, longitude: 77.6602 },
  { name: "PVR Directors Cut, Forum Rex Walk Brigade Road, Bengaluru", area: "Brigade Road / MG Road", venueType: "MULTIPLEX", formatTags: ["Director's Cut", "4K Laser", "Dolby Atmos"], latitude: 12.9735, longitude: 77.6069 },
  { name: "PVR MSR Elements Mall, Tanisandhra Main Road, Bengaluru", area: "Thanisandra / Nagawara", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.0462, longitude: 77.6248 },
  { name: "PVR VR, Whitefield Road, Bengaluru", area: "Whitefield", venueType: "MULTIPLEX", formatTags: ["IMAX", "4DX", "Dolby Atmos"], latitude: 12.9962, longitude: 77.6948 },
  { name: "PVR Phoenix Marketcity Mall, Whitefield Road, Bengaluru", area: "Whitefield / Mahadevapura", venueType: "MULTIPLEX", formatTags: ["IMAX", "4DX", "Dolby Atmos"], latitude: 12.9966, longitude: 77.6964 },
  { name: "PVR Nexus (Formerly Forum), Koramangala, Bengaluru", area: "Koramangala", venueType: "MULTIPLEX", formatTags: ["4K Laser", "Dolby Atmos", "Gold"], latitude: 12.9345, longitude: 77.6112 },
  { name: "PVR Orion Mall, Dr Rajkumar Road, Bengaluru", area: "Rajajinagar", venueType: "MULTIPLEX", formatTags: ["4DX", "Dolby Atmos", "Gold"], latitude: 13.0110, longitude: 77.5549 },
  { name: "PVR GT World Mall, Magadi Road, Bengaluru", area: "Magadi Road", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9756, longitude: 77.5544 },
  { name: "PVR Vega City, Bannerghatta Road, Bengaluru", area: "Bannerghatta Road", venueType: "MULTIPLEX", formatTags: ["IMAX", "4DX", "Dolby Atmos"], latitude: 12.9076, longitude: 77.6011 },
  { name: "PVR Superplex Forum Mall, Kanakapura Road, Bengaluru", area: "Kanakapura Road", venueType: "MULTIPLEX", formatTags: ["IMAX", "LUXE", "PXL", "Dolby Atmos"], latitude: 12.8878, longitude: 77.5621 },
  { name: "PVR Vaishnavi Sapphire Mall, Yashwantpur, Bengaluru", area: "Yeshwanthpur", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.0253, longitude: 77.5499 },
  { name: "PVR Bhartiya Mall Of Bengaluru, Bhartiya City Mall, Bengaluru", area: "Bhartiya City / Thanisandra", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos", "LUXE"], latitude: 13.0819, longitude: 77.6383 },
  { name: "PVR Aura Park Square, Whitefield, Bengaluru", area: "Whitefield", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9877, longitude: 77.7364 },
  { name: "Innovative Multiplex Marathahalli, Near Marathalli Junction, Bengaluru", area: "Marathahalli", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9569, longitude: 77.7011 },
  { name: "Newfangled Miniplex (Twin Seat), MG Road, Bengaluru", area: "MG Road", venueType: "MULTIPLEX", formatTags: ["Miniplex", "Twin Seat"], latitude: 12.9756, longitude: 77.6066 },

  // Single Screens & TicketNew Listings (18)
  { name: "Bhoomika Theatre 2K, Majestic, Bengaluru", area: "Majestic", venueType: "SINGLE_SCREEN", latitude: 12.9776, longitude: 77.5736 },
  { name: "Abhinay Theatre 2K Cinema, Gandhinagar, Bangalore", area: "Gandhinagar", venueType: "SINGLE_SCREEN", latitude: 12.9784, longitude: 77.5754 },
  { name: "Santosh Theatre, Gandhinagar, Bengaluru", area: "Gandhinagar", venueType: "SINGLE_SCREEN", latitude: 12.9780, longitude: 77.5768 },
  { name: "Narthaki & Sapna 4K Dolby 7.1 Digital Cinema, Bengaluru", area: "Gandhinagar / Majestic", venueType: "SINGLE_SCREEN", latitude: 12.9772, longitude: 77.5760 },
  { name: "Sharada Cinemas A/C, S.P Road, Bengaluru", area: "SP Road", venueType: "SINGLE_SCREEN", latitude: 12.9668, longitude: 77.5819 },
  { name: "Vaibhav Digital 4K Dolby 7.1, SanjayNagar, Bengaluru", area: "Sanjaynagar", venueType: "SINGLE_SCREEN", latitude: 13.0358, longitude: 77.5767 },
  { name: "Vinayaka Cineluxe 4K RGB Laser Dolby Atmos, Marathahalli", area: "Marathahalli", venueType: "SINGLE_SCREEN", latitude: 12.9591, longitude: 77.6974 },
  { name: "Srinivasa Cinema 4K Dolby Atmos, SG Palya, Bengaluru", area: "SG Palya / Koramangala", venueType: "SINGLE_SCREEN", latitude: 12.9369, longitude: 77.6061 },
  { name: "KRG Soundarya Mahal, True RGB 4K 3D Projection, Doddaballapur", area: "Doddaballapur", venueType: "SINGLE_SCREEN", latitude: 13.2957, longitude: 77.5376 },
  { name: "Sri Lakshmi Cinemas A/C 4K, Gottigere, Bengaluru", area: "Gottigere", venueType: "SINGLE_SCREEN", latitude: 12.8595, longitude: 77.5897 },
  { name: "Vinayaka Cinemas 4K Dolby 11.5 A/C, Harinagar, Bengaluru", area: "Harinagar", venueType: "SINGLE_SCREEN", latitude: 12.8851, longitude: 77.5679 },
  { name: "Srinivasa Theatre AC 4K Dolby Atmos, Kadugodi, Bengaluru", area: "Kadugodi / Whitefield", venueType: "SINGLE_SCREEN", latitude: 12.9990, longitude: 77.7618 },
  { name: "Murali Cinemas (Gokula) 4K Dolby 7.1, Mathikere, Bengaluru", area: "Mathikere", venueType: "SINGLE_SCREEN", latitude: 13.0334, longitude: 77.5582 },
  { name: "Sri Vajreshwari Cinemas AC 4K Dolby Atmos, Ullal, Bengaluru", area: "Ullal", venueType: "SINGLE_SCREEN", latitude: 12.9592, longitude: 77.4848 },
  { name: "Kamakhya 4K Dolby Atmos 3D A/C Cinema, Banashankari, Bengaluru", area: "Banashankari", venueType: "SINGLE_SCREEN", latitude: 12.9255, longitude: 77.5468 },
  { name: "Aruna Theatre A/C 4K 7.1 Dolby 3D, Srirampuram, Bengaluru", area: "Srirampuram", venueType: "SINGLE_SCREEN", latitude: 12.9906, longitude: 77.5637 },
  { name: "Roopa Cinema 4K Dolby Atmos 3D A/C, Nelamangala, Bengaluru", area: "Nelamangala", venueType: "SINGLE_SCREEN", latitude: 13.0977, longitude: 77.3937 },
  { name: "Vaibhav Cinemas RGB Laser 4K Projection, Doddaballapur", area: "Doddaballapur", venueType: "SINGLE_SCREEN", latitude: 13.2957, longitude: 77.5376 },
];

/**
 * Exact verified BookMyShow (Bengaluru) cinema display names from
 * `in.bookmyshow.com/bengaluru/cinemas`.
 * Original spelling, casing, spacing, and quirks are preserved verbatim.
 */
const RAW_BENGALURU_BMS_VENUES: RawBengaluruVenue[] = [
  // Multiplexes (39)
  { name: "INOX: Megaplex Mall of Asia Bangalore", area: "Hebbal / Byatarayanapura", venueType: "MULTIPLEX", formatTags: ["IMAX", "Insignia", "4DX", "Dolby Atmos"], latitude: 13.0706, longitude: 77.5919 },
  { name: "INOX: M5 Ecity, Bengaluru", area: "Electronic City", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.8452, longitude: 77.6602 },
  { name: "INOX: Galleria Mall, Yelahanka", area: "Yelahanka", venueType: "MULTIPLEX", formatTags: ["Insignia", "Dolby Atmos"], latitude: 13.0913, longitude: 77.5955 },
  { name: "INOX: Mantri Square, Malleshwaram", area: "Malleshwaram", venueType: "MULTIPLEX", formatTags: ["4K Laser", "Dolby Atmos"], latitude: 12.9913, longitude: 77.5712 },
  { name: "INOX: Nexus, Whitefield", area: "Whitefield", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9592, longitude: 77.7498 },
  { name: "INOX: Garuda Yelahanka, Bengaluru", area: "Yelahanka", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.1007, longitude: 77.5963 },
  { name: "INOX: Central, JP Nagar, Mantri Junction", area: "JP Nagar", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9173, longitude: 77.5866 },
  { name: "INOX Lido: Off MG Road, Ulsoor", area: "Ulsoor / MG Road", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9735, longitude: 77.6203 },
  { name: "INOX: Arcadia, Brigade Utopia, Bengaluru", area: "Varthur / Gunjur", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9406, longitude: 77.7413 },
  { name: "INOX:SBR Horizon, Seegehalli Whitefield-Hoskote Rd", area: "Seegehalli / Whitefield", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.0085, longitude: 77.7563 },
  { name: "INOX: Garuda Mall, Magrath Road", area: "Magrath Road / MG Road", venueType: "MULTIPLEX", formatTags: ["Insignia", "Dolby Atmos"], latitude: 12.9702, longitude: 77.6099 },
  { name: "PVR: Orion Mall, Dr Rajkumar Road", area: "Rajajinagar", venueType: "MULTIPLEX", formatTags: ["4DX", "Dolby Atmos", "Gold"], latitude: 13.0110, longitude: 77.5549 },
  { name: "PVR: Superplex Forum Mall, Kanakapura Road", area: "Kanakapura Road", venueType: "MULTIPLEX", formatTags: ["IMAX", "LUXE", "PXL", "Dolby Atmos"], latitude: 12.8878, longitude: 77.5621 },
  { name: "PVR: Nexus (Formerly Forum), Koramangala", area: "Koramangala", venueType: "MULTIPLEX", formatTags: ["4K Laser", "Dolby Atmos", "Gold"], latitude: 12.9345, longitude: 77.6112 },
  { name: "PVR: Vega City, Bannerghatta Road", area: "Bannerghatta Road", venueType: "MULTIPLEX", formatTags: ["IMAX", "4DX", "Dolby Atmos"], latitude: 12.9076, longitude: 77.6011 },
  { name: "PVR: Bhartiya Mall of Bengaluru", area: "Bhartiya City / Thanisandra", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos", "LUXE"], latitude: 13.0819, longitude: 77.6383 },
  { name: "PVR: VR Bengaluru, Whitefield Road", area: "Whitefield", venueType: "MULTIPLEX", formatTags: ["IMAX", "4DX", "Dolby Atmos"], latitude: 12.9962, longitude: 77.6948 },
  { name: "PVR: Soul Spirit Central Mall, Bellandur", area: "Bellandur", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9261, longitude: 77.6762 },
  { name: "PVR: Global Mall, Mysore Road, Bengaluru", area: "Mysore Road", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9355, longitude: 77.5142 },
  { name: "PVR: MSR Elements Mall, Tanisandhra Main Road", area: "Thanisandra / Nagawara", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.0462, longitude: 77.6248 },
  { name: "PVR: GT World Mall, Magadi Road", area: "Magadi Road", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9756, longitude: 77.5544 },
  { name: "PVR: Orion Uptown, Old Madras Road, Bengaluru", area: "Old Madras Road", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.0581, longitude: 77.7440 },
  { name: "PVR: Vaishnavi Sapphire Mall, Yeshwanthpur", area: "Yeshwanthpur", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.0253, longitude: 77.5499 },
  { name: "PVR: Phoenix Marketcity Mall, Whitefield Road", area: "Whitefield / Mahadevapura", venueType: "MULTIPLEX", formatTags: ["IMAX", "4DX", "Dolby Atmos"], latitude: 12.9966, longitude: 77.6964 },
  { name: "PVR: Aura Park Square, Whitefield", area: "Whitefield", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9877, longitude: 77.7364 },
  { name: "Cinepolis: Nexus Shantiniketan, Bengaluru", area: "Whitefield / Thigalarapalya", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9896, longitude: 77.7281 },
  { name: "Cinepolis: Lulu Mall, Bengaluru", area: "Rajajinagar", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos", "Recliners"], latitude: 12.9718, longitude: 77.5624 },
  { name: "Cinepolis: Royal Meenakshi Mall", area: "Bannerghatta Road", venueType: "MULTIPLEX", formatTags: ["4DX", "Dolby Atmos"], latitude: 12.8758, longitude: 77.5959 },
  { name: "Cinepolis: Orion Avenue Mall, Banaswadi", area: "Banaswadi", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 13.0056, longitude: 77.6383 },
  { name: "Cinepolis: SJR (Central Mall) Arekere, Bannergatta", area: "Arekere / Bannerghatta", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.8886, longitude: 77.5979 },
  { name: "Cinepolis: Binnypet Mall", area: "Binnypet", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9708, longitude: 77.5608 },
  { name: "AMB Cinemas Kapali: Bengaluru", area: "Gandhinagar / Majestic", venueType: "MULTIPLEX", formatTags: ["Barco 4K Laser", "Dolby Atmos", "M-Lounge"], latitude: 12.9779, longitude: 77.5757 },
  { name: "MIRAJ CINEMAS: TGN Lotus Elite, Sunkadakatte", area: "Sunkadakatte", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos"], latitude: 12.9897, longitude: 77.5060 },
  { name: "Movietime Cinemas: YGR Signature Mall, RR Nagar", area: "RR Nagar", venueType: "MULTIPLEX", formatTags: ["Dolby Atmos", "Recliners"], latitude: 12.9279, longitude: 77.5159 },
  { name: "Cinephile HSR Layout: PNR Felicity Mall Haralur Rd", area: "HSR Layout / Haralur", venueType: "MULTIPLEX", formatTags: ["4K Laser", "Dolby Atmos"], latitude: 12.9056, longitude: 77.6519 },
  { name: "Gopalan Grand Mall: Old Madras Road", area: "Old Madras Road", venueType: "MULTIPLEX", formatTags: ["Dolby Digital"], latitude: 12.9936, longitude: 77.6612 },
  { name: "Gopalan Cinemas: Arcade Mall, Mysore Road", area: "Mysore Road", venueType: "MULTIPLEX", formatTags: ["Dolby Digital"], latitude: 12.9445, longitude: 77.5236 },
  { name: "Gopalan Cinemas: Bannerghatta Road", area: "Bannerghatta Road", venueType: "MULTIPLEX", formatTags: ["Dolby Digital"], latitude: 12.8936, longitude: 77.5999 },
  { name: "Gopalan Mall: Sirsi Circle", area: "Sirsi Circle / Chamarajpet", venueType: "MULTIPLEX", formatTags: ["Dolby Digital"], latitude: 12.9589, longitude: 77.5579 },

  // Single Screens & Standalone Cinemas (29)
  { name: "Sandhya Cinema: Bengaluru", area: "Madiwala", venueType: "SINGLE_SCREEN", latitude: 12.9226, longitude: 77.6174 },
  { name: "Lakshmi Cinema 4K Dolby Atmos RGB Laser Tavarekere", area: "Tavarekere / BTM", venueType: "SINGLE_SCREEN", latitude: 12.9209, longitude: 77.6101 },
  { name: "Brundha RGB Laser 4K Projection: Hongasandra DMart", area: "Hongasandra / Bommanahalli", venueType: "SINGLE_SCREEN", latitude: 12.9001, longitude: 77.6246 },
  { name: "Sri Krishna RGB Laser 4K Projection: Bomanahalli", area: "Bommanahalli", venueType: "SINGLE_SCREEN", latitude: 12.9016, longitude: 77.6256 },
  { name: "Rockline Cinemas: Jalahalli Cross", area: "Jalahalli Cross", venueType: "SINGLE_SCREEN", latitude: 13.0389, longitude: 77.5197 },
  { name: "Prasanna Digital 4K Cinema: Magadi Road", area: "Magadi Road", venueType: "SINGLE_SCREEN", latitude: 12.9746, longitude: 77.5553 },
  { name: "Sri Raghavendra Cinemas: Hoskote", area: "Hoskote", venueType: "SINGLE_SCREEN", latitude: 13.0707, longitude: 77.7981 },
  { name: "Sri Venkateshwara Digital 4K Cinema: Girinagar", area: "Girinagar", venueType: "SINGLE_SCREEN", latitude: 12.9422, longitude: 77.5439 },
  { name: "V Cinema (Vijayalakshmi Theatre): Garudacharpalya", area: "Garudacharpalya", venueType: "SINGLE_SCREEN", latitude: 12.9901, longitude: 77.6997 },
  { name: "Sri Thirumala 4K A/C Dolby Atmos: Agara", area: "Agara / HSR Layout", venueType: "SINGLE_SCREEN", latitude: 12.9207, longitude: 77.6481 },
  { name: "Venkateshwara A/c 4K Dolby Atmos: K.R.Puram", area: "KR Puram", venueType: "SINGLE_SCREEN", latitude: 13.0012, longitude: 77.6961 },
  { name: "Sri Lakshmi A/C 4K Projection: Rammurthy Nagar", area: "Ramamurthy Nagar", venueType: "SINGLE_SCREEN", latitude: 13.0163, longitude: 77.6785 },
  { name: "Venkateshwara Theatre - Konappana Agrahara (E.City", area: "Electronic City / Konappana Agrahara", venueType: "SINGLE_SCREEN", latitude: 12.8594, longitude: 77.6650 },
  { name: "Vaibhav Digital 4k Dolby 7.1: Sanjaynagar", area: "Sanjaynagar", venueType: "SINGLE_SCREEN", latitude: 13.0358, longitude: 77.5767 },
  { name: "Maruthi Cinemas 4K AC Dolby 7.1: RajgopalNagar", area: "Rajagopalnagar", venueType: "SINGLE_SCREEN", latitude: 13.0117, longitude: 77.5082 },
  { name: "Vaishnavi and Vaibhavi Cinema: Uttarahalli", area: "Uttarahalli", venueType: "SINGLE_SCREEN", latitude: 12.9069, longitude: 77.5521 },
  { name: "Navrang Theatre: Rajaji Nagar", area: "Rajajinagar", venueType: "SINGLE_SCREEN", latitude: 12.9985, longitude: 77.5528 },
  { name: "Kino Cinemas: Seegehalli Kadugodi, Bengaluru", area: "Seegehalli / Kadugodi", venueType: "SINGLE_SCREEN", latitude: 13.0085, longitude: 77.7563 },
  { name: "V Cinemas: T.C Palya Main Road, Ramamurthy Nagar", area: "Ramamurthy Nagar / TC Palya", venueType: "SINGLE_SCREEN", latitude: 13.0257, longitude: 77.6790 },
  { name: "Bharathi Theatre (Peenya) A/C 4K 7.1 Dolby Digital", area: "Peenya", venueType: "SINGLE_SCREEN", latitude: 13.0285, longitude: 77.5197 },
  { name: "Roopa Cinema 4K Dolby Atmos 3D A/C: Nelamangala", area: "Nelamangala", venueType: "SINGLE_SCREEN", latitude: 13.0977, longitude: 77.3937 },
  { name: "Mukunda 4K Dolby Atmos: M.S.Nagar", area: "MS Nagar / Banaswadi", venueType: "SINGLE_SCREEN", latitude: 13.0014, longitude: 77.6300 },
  { name: "Manasa RGB Laser ATMOS: Konanakunte", area: "Konanakunte", venueType: "SINGLE_SCREEN", latitude: 12.8851, longitude: 77.5679 },
  { name: "Swagath ShankarNag (ONYX) LED Cinema: MG Road", area: "MG Road", venueType: "SINGLE_SCREEN", latitude: 12.9746, longitude: 77.6094 },
  { name: "Veeresh Cinemas: Magadi Road", area: "Magadi Road", venueType: "SINGLE_SCREEN", latitude: 12.9748, longitude: 77.5474 },
  { name: "Robin Theater 4K Dolby Atmos: Kengeri Upanagara", area: "Kengeri Upanagara", venueType: "SINGLE_SCREEN", latitude: 12.9173, longitude: 77.4840 },
  { name: "Pushpanjali B N Pura: A/C 2K Dolby 7.1", area: "BN Pura / Baiyappanahalli", venueType: "SINGLE_SCREEN", latitude: 12.9905, longitude: 77.6524 },
  { name: "Goverdhan Theatre: Yeshwantpur", area: "Yeshwanthpur", venueType: "SINGLE_SCREEN", latitude: 13.0235, longitude: 77.5515 },
  { name: "AANJANA Chitrra Mandira 4K A/C: Magadi Road", area: "Magadi Road", venueType: "SINGLE_SCREEN", latitude: 12.9746, longitude: 77.5535 },
];

export const BENGALURU_DISTRICT_THEATRES: TheatreOption[] = buildBlrOptions(
  RAW_BENGALURU_DISTRICT_VENUES
);

export const BENGALURU_BMS_THEATRES: TheatreOption[] = buildBlrOptions(
  RAW_BENGALURU_BMS_VENUES
);

/** Backward-compatible alias for District Bengaluru options */
export const BENGALURU_THEATRE_OPTIONS: TheatreOption[] =
  BENGALURU_DISTRICT_THEATRES;
