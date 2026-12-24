import type { CityCode } from "@/shared/lib/cities";
import type { TheatreLocality, TheatreOption, TheatreVenueType } from "@/shared/types/alert";

export interface BmsSeedVenueInput {
  name: string;
  areaOrLocality: string;
  bmsVenueCode?: string;
  sourceUrl?: string;
  formatTags?: string[];
}

export interface BmsApiTheatreRow {
  id: string;
  city?: string;
  bmsVenueCode: string;
  name: string;
  normalizedName: string;
  areaOrLocality: string | null;
  locality?: string;
  localityLabel?: string;
  venueType?: string;
  formatTags?: string[];
  keywords?: string[];
  latitude?: number | null;
  longitude?: number | null;
}

export function toBmsVenueCode(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function toBmsNormalizedName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Exact 96 Hyderabad venue names as listed on BookMyShow's Hyderabad cinemas directory.
 * Original spelling, capitalization, numbers, and punctuation are preserved verbatim.
 */
export const BMS_HYDERABAD_VENUES: BmsSeedVenueInput[] = [
  { name: "AMB Cinemas: Gachibowli", areaOrLocality: "Gachibowli", formatTags: ["Barco 4K Laser", "Dolby Atmos", "M-Lounge"] },
  { name: "Prasads Multiplex: Hyderabad", areaOrLocality: "Khairtabad", formatTags: ["PCX", "Barco 4K Laser", "Dolby Atmos"] },
  { name: "Asian Lakshmikala Cinepride: Moosapet", areaOrLocality: "Moosapet", formatTags: ["4K Laser", "Dolby Atmos"] },
  { name: "ALLU Cinemas: Kokapet", areaOrLocality: "Kokapet", formatTags: ["4K Laser", "Dolby Atmos", "Dolby Cinema"] },
  { name: "ART CINEMAS: Vanasthalipuram", areaOrLocality: "Vanasthalipuram", formatTags: ["4K Laser", "Dolby Atmos"] },
  { name: "Aparna Cinemas: Nallagandla", areaOrLocality: "Nallagandla", formatTags: ["4K Laser", "Dolby Atmos", "VIP"] },
  { name: "AAA Cinemas: Ameerpet", areaOrLocality: "Ameerpet", formatTags: ["EPIQ", "4K Laser", "Dolby Atmos"] },
  { name: "PVR: Nexus Mall Kukatpally, Hyderabad", areaOrLocality: "Kukatpally", formatTags: ["4DX", "Dolby Atmos", "Recliners"] },
  { name: "Cinepolis: TNR North City, Suchitra, Hyderabad", areaOrLocality: "Suchitra", formatTags: ["Dolby Atmos"] },
  { name: "Sree Ramulu 70mm 4K Laser: Moosapet", areaOrLocality: "Moosapet", formatTags: ["70MM", "4K Laser", "Dolby Atmos"] },
  { name: "Miraj Cinemas: CineTown, Miyapur", areaOrLocality: "Miyapur", formatTags: ["Dolby 7.1"] },
  { name: "PVR Lakeshore PXL 4K Laser ATMOS DTS-X Y Junction", areaOrLocality: "Kukatpally", formatTags: ["PXL", "4K Laser", "Dolby Atmos", "DTS-X"] },
  { name: "MovieMax: AMR, ECIL Secunderabad", areaOrLocality: "ECIL", formatTags: ["Dolby Atmos"] },
  { name: "INOX: GSM Mall, Hyderabad", areaOrLocality: "Madinaguda", formatTags: ["Dolby Atmos"] },
  { name: "Cinepolis: Lulu Mall, Hyderabad", areaOrLocality: "Kukatpally", formatTags: ["Dolby Atmos", "Recliners"] },
  { name: "Sai Ranga70MM 4KLaser Dolby7.1 AirCooled: Miyapur", areaOrLocality: "Miyapur", formatTags: ["70MM", "4K Laser", "Dolby 7.1"] },
  { name: "Cineverse Multiplex: Uppal", areaOrLocality: "Uppal", formatTags: ["Dolby Atmos"] },
  { name: "GPR Multiplex: Nizampet, Hyderabad", areaOrLocality: "Nizampet", formatTags: ["4K Laser", "Dolby Atmos"] },
  { name: "Bhramaramba 70MM A/C 4K Dolby: Kukatpally", areaOrLocality: "Kukatpally", formatTags: ["70MM", "4K Laser", "Dolby Atmos"] },
  { name: "Mallikarjuna 70mm A/C DTS: Kukatpally", areaOrLocality: "Kukatpally", formatTags: ["70MM", "DTS"] },
  { name: "Asian Cinemart: RC Puram", areaOrLocality: "RC Puram", formatTags: ["Dolby Digital"] },
  { name: "Cinepolis: DSL Virtue Mall Uppal, Hyderabad", areaOrLocality: "Uppal", formatTags: ["Dolby Atmos"] },
  { name: "Gokul 70MM 4K DTS: Erragadda", areaOrLocality: "Erragadda", formatTags: ["70MM", "4K Laser", "DTS"] },
  { name: "Asian M Cube Mall: Attapur", areaOrLocality: "Attapur", formatTags: ["Dolby Atmos"] },
  { name: "PVR: Atrium Gachibowli, Hyderabad", areaOrLocality: "Gachibowli", formatTags: ["Dolby Atmos"] },
  { name: "PVR: Next Galleria Mall, Panjagutta", areaOrLocality: "Panjagutta", formatTags: ["4DX", "Dolby Atmos"] },
  { name: "Sandhya 70MM 4K Dolby Atmos: RTC X Roads", areaOrLocality: "RTC X Roads", formatTags: ["70MM", "4K Laser", "Dolby Atmos"] },
  { name: "Arjun 70MM: Kukatpally", areaOrLocality: "Kukatpally", formatTags: ["70MM", "Dolby 7.1"] },
  { name: "Asian Cineplanet Multiplex: Kompally", areaOrLocality: "Kompally", formatTags: ["4K Laser", "Dolby Atmos"] },
  { name: "Sri Sai Ram 70mm A/C 4k RGB Dolby 7.1:Malkajgiri", areaOrLocality: "Malkajgiri", formatTags: ["70MM", "4K Laser", "Dolby 7.1"] },
  { name: "INOX: Ashoka One, 4K LASER Dolby ATMOS: Kukatpally", areaOrLocality: "Kukatpally", formatTags: ["Insignia", "4K Laser", "Dolby Atmos"] },
  { name: "PVR: Preston, Gachibowli Hyderabad", areaOrLocality: "Gachibowli", formatTags: ["Dolby 7.1"] },
  { name: "INOX: Sattva Necklace Mall, Kavadiguda", areaOrLocality: "Kavadiguda", formatTags: ["Dolby Atmos"] },
  { name: "Sandhya 35mm 4k Laser & Dolby Atmos: RTC X Roads", areaOrLocality: "RTC X Roads", formatTags: ["35MM", "4K Laser", "Dolby Atmos"] },
  { name: "JP Cinemas: Chandanagar", areaOrLocality: "Chandanagar", formatTags: ["Dolby Digital"] },
  { name: "Cinepolis: Mantra Mall, Attapur", areaOrLocality: "Attapur", formatTags: ["Dolby 7.1"] },
  { name: "BR Hitech 70mm: Madhapur", areaOrLocality: "Madhapur", formatTags: ["70MM", "Dolby Digital"] },
  { name: "PVR Superplex Inorbit: LUXE, PXL, 4DX: Cyberabad", areaOrLocality: "Madhapur", formatTags: ["PXL", "4DX", "LUXE", "Dolby Atmos"] },
  { name: "INOX: Odeon 4K, LASER, ATMOS, DTS-X: RTC X Roads", areaOrLocality: "RTC X Roads", formatTags: ["4K Laser", "Dolby Atmos", "DTS-X"] },
  { name: "Aparna Cinemas: Shamshabad", areaOrLocality: "Shamshabad", formatTags: ["4K Laser", "Dolby Atmos", "VIP"] },
  { name: "Asian Sha & Shahensha: Chintal", areaOrLocality: "Chintal", formatTags: ["2K", "Dolby Digital"] },
  { name: "PVR: Irrum Manzil, Hyderabad", areaOrLocality: "Khairtabad", formatTags: ["PXL", "Dolby Atmos"] },
  { name: "Asian Radhika Multiplex: ECIL", areaOrLocality: "ECIL", formatTags: ["4K Laser", "Dolby Atmos"] },
  { name: "INOX: Prism Mall, Hyderabad", areaOrLocality: "Gachibowli", formatTags: ["Dolby Atmos"] },
  { name: "PVR ICON: Hitech, Madhapur, Hyderabad", areaOrLocality: "Madhapur", formatTags: ["Dolby Atmos", "Recliners"] },
  { name: "Asian Mukta A2 Sensation Cinema: Kairathabad", areaOrLocality: "Khairtabad", formatTags: ["Dolby 7.1"] },
  { name: "Miraj Cinemas: Anand Mall and Movies, Narsingi", areaOrLocality: "Narsingi", formatTags: ["Dolby Atmos"] },
  { name: "PVR: Musarambagh, Hyderabad", areaOrLocality: "Musarambagh", formatTags: ["Dolby Atmos"] },
  { name: "Asian Jyothi: RC Puram", areaOrLocality: "RC Puram", formatTags: ["2K"] },
  { name: "Sudarshan 35MM 4k Laser & Dolby Atmos: RTC X Roads", areaOrLocality: "RTC X Roads", formatTags: ["35MM", "4K Laser", "Dolby Atmos"] },
  { name: "Miraj Cinemas: Shalini Shivani, Kothapet", areaOrLocality: "Kothapet", formatTags: ["Dolby 7.1"] },
  { name: "Miraj Cinemas: A2A Central Mall, Balanagar", areaOrLocality: "Balanagar", formatTags: ["Dolby Atmos"] },
  { name: "Asian Super Cinema: Balapur", areaOrLocality: "Balapur", formatTags: ["2K"] },
  { name: "PVR: Central Mall, Panjagutta", areaOrLocality: "Panjagutta", formatTags: ["Dolby 7.1"] },
  { name: "INOX GVK One, Banjara Hills: Hyderabad", areaOrLocality: "Banjara Hills", formatTags: ["Insignia", "Dolby Atmos"] },
  { name: "Asian Rajya Lakshmi: Uppal", areaOrLocality: "Uppal", formatTags: ["2K"] },
  { name: "Vijetha 70MM 4k Atmos: Borabanda", areaOrLocality: "Borabanda", formatTags: ["70MM", "4K Laser", "Dolby Atmos"] },
  { name: "INOX: SMR Vinay Metro Mall, Dolby ATMOS: Miyapur", areaOrLocality: "Miyapur", formatTags: ["Dolby Atmos"] },
  { name: "PVR: RK Cineplex, Hyderabad", areaOrLocality: "Banjara Hills", formatTags: ["Dolby Atmos"] },
  { name: "Mahalaxmi Complex: Kothapet", areaOrLocality: "Kothapet", formatTags: ["2K"] },
  { name: "Miraj Cinemas: Raghavendra, Malkajgiri", areaOrLocality: "Malkajgiri", formatTags: ["Dolby 7.1"] },
  { name: "Miraj Cinemas: Geeta, Chandanagar", areaOrLocality: "Chandanagar", formatTags: ["Dolby 7.1"] },
  { name: "INOX: Maheshwari Parmeshwari Mall, Kachiguda", areaOrLocality: "Kachiguda", formatTags: ["Dolby Atmos"] },
  { name: "Devi 70MM 4K Laser & Dolby Atmos: RTC X Roads", areaOrLocality: "RTC X Roads", formatTags: ["70MM", "4K Laser", "Dolby Atmos"] },
  { name: "Cinepolis: CCPL Mall Malkajgiri, Hyderabad", areaOrLocality: "Malkajgiri", formatTags: ["Dolby 7.1"] },
  { name: "Platinum Movietime Cinema: Gachibowli SLN Terminus", areaOrLocality: "Gachibowli", formatTags: ["Dolby Atmos", "Recliners"] },
  { name: "Vyjayanthi Cinema A/C 2K: Nacharam", areaOrLocality: "Nacharam", formatTags: ["2K"] },
  { name: "Asian Mukund Cinema: Medchal", areaOrLocality: "Medchal", formatTags: ["2K"] },
  { name: "UK Cineplex: Nacharam, Hyderabad", areaOrLocality: "Nacharam", formatTags: ["Dolby Digital"] },
  { name: "Tivoli Cinemas: Secunderabad", areaOrLocality: "Secunderabad", formatTags: ["4K Laser", "Dolby Atmos"] },
  { name: "VLS Sridevi 2K A/C Dts: Chilakalguda", areaOrLocality: "Chilakalguda", formatTags: ["2K", "DTS"] },
  { name: "Asian Tarakarama Cineplex: Kachiguda", areaOrLocality: "Kachiguda", formatTags: ["4K Laser", "Dolby Atmos"] },
  { name: "Movietime Cinemas: SKY Mall, Erragadda X Road", areaOrLocality: "Erragadda", formatTags: ["Recliners", "Dolby Atmos"] },
  { name: "Sushma 2K Dolby Digital Cinema: Vanasthalipuram", areaOrLocality: "Vanasthalipuram", formatTags: ["2K", "Dolby Digital"] },
  { name: "Alankar (Pratap Theatre): Langer House", areaOrLocality: "Langer House", formatTags: ["2K"] },
  { name: "Cinepolis: Sudha Cinemas, Hyderabad", areaOrLocality: "Shalibanda", formatTags: ["Dolby 7.1"] },
  { name: "Prashant Cinema: Secunderabad (Newly Renovated)", areaOrLocality: "Secunderabad", formatTags: ["4K Laser", "Dolby Atmos"] },
  { name: "Sri Krishna 70MM: Uppal", areaOrLocality: "Uppal", formatTags: ["70MM"] },
  { name: "CONNPLEX Luxuriance Cinemas: Mpm Mall, Banjara Hil", areaOrLocality: "Banjara Hills", formatTags: ["4K Laser", "Dolby Atmos", "Recliners"] },
  { name: "Bhujanga 70MM: Jeedimetla", areaOrLocality: "Jeedimetla", formatTags: ["70MM"] },
  { name: "Sree Ramana 70MM 4K Laser & Dolby 7.1: Amberpet", areaOrLocality: "Amberpet", formatTags: ["70MM", "4K Laser", "Dolby 7.1"] },
  { name: "ROONGTA CINEMAS: NOVUM, NAMPALLY", areaOrLocality: "Nampally", formatTags: ["Dolby Atmos"] },
  { name: "Ramakrishna 35mm: Abids", areaOrLocality: "Abids", formatTags: ["35MM"] },
  { name: "Rama Krishna 70mm: Abids", areaOrLocality: "Abids", formatTags: ["70MM"] },
  { name: "Sree Ramana Gold 4K & Dolby 7.1: Amberpet", areaOrLocality: "Amberpet", formatTags: ["4K Laser", "Dolby 7.1"] },
  { name: "Aradhana Theatre: Hyderabad", areaOrLocality: "Tarnaka", formatTags: ["70MM"] },
  { name: "Sree Sai Raja Theatre: Musheerabad", areaOrLocality: "Musheerabad", formatTags: ["2K"] },
  { name: "Lakshmi Kala Mandir: Alwal", areaOrLocality: "Alwal", formatTags: ["70MM"] },
  { name: "Laxmi 70MM A/C LASER DOLBY 7.1: Shamshabad", areaOrLocality: "Shamshabad", formatTags: ["70MM", "4K Laser", "Dolby 7.1"] },
  { name: "Kumar Theatre: Kachiguda", areaOrLocality: "Kachiguda", formatTags: ["70MM", "2K"] },
  { name: "Santosh Theatre: Ibrahimpatnam", areaOrLocality: "Ibrahimpatnam", formatTags: ["2K"] },
  { name: "Saptagiri 70MM 4K & Dolby Digital: RTC X Roads", areaOrLocality: "RTC X Roads", formatTags: ["70MM", "4K Laser", "Dolby Digital"] },
  { name: "Metro Cinema: Bahadurpura", areaOrLocality: "Bahadurpura", formatTags: ["70MM"] },
  { name: "PVR: HSR ARC Hyderabad", areaOrLocality: "Uppal", formatTags: ["Dolby Atmos"] },
  { name: "Sri Krishna Theatre: Aliabad (Shameerpet)", areaOrLocality: "Aliabad", formatTags: ["2K"] },
  { name: "Yakut Mahal Theater: Yakutpura", areaOrLocality: "Yakutpura", formatTags: ["2K"] },
];

const VENUE_FORMAT_TAGS_BY_CODE = new Map<string, string[]>(
  BMS_HYDERABAD_VENUES.filter((v) => v.formatTags && v.formatTags.length > 0).map(
    (v) => [toBmsVenueCode(v.name), v.formatTags!]
  )
);

export function detectLocality(name: string): {
  locality: Exclude<TheatreLocality, "ALL">;
  localityLabel: string;
} {
  const lower = name.toLowerCase();

  if (
    lower.startsWith("amb ") ||
    lower.startsWith("prasads ") ||
    lower.startsWith("aaa ") ||
    lower.startsWith("allu ") ||
    lower.startsWith("aparna ") ||
    lower.startsWith("art ") ||
    lower.startsWith("connplex ")
  ) {
    return {
      locality: "SIGNATURE",
      localityLabel: "Signature & Flagship Multiplexes",
    };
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
  if (lower.includes("mythri")) {
    return { locality: "MYTHRI", localityLabel: "Mythri Theatres" };
  }
  if (
    lower.startsWith("asian ") ||
    lower.startsWith("svc ") ||
    lower.startsWith("cineverse ") ||
    lower.startsWith("gpr multiplex")
  ) {
    return { locality: "ASIAN_SVC", localityLabel: "Asian & SVC Cinemas" };
  }
  if (
    lower.includes("movietime") ||
    lower.includes("moviemax") ||
    lower.includes("roongta")
  ) {
    return {
      locality: "MOVIETIME_ROONGTA",
      localityLabel: "Movietime, MovieMax & Roongta Cinemas",
    };
  }

  return {
    locality: "SINGLE_SCREEN",
    localityLabel: "Single Screens & Iconic 70MM Theatres",
  };
}

export function detectVenueType(
  name: string,
  locality: Exclude<TheatreLocality, "ALL">
): TheatreVenueType {
  if (
    locality === "SIGNATURE" ||
    locality === "PVR" ||
    locality === "INOX" ||
    locality === "CINEPOLIS" ||
    locality === "MIRAJ" ||
    locality === "MOVIETIME_ROONGTA"
  ) {
    return "MULTIPLEX";
  }
  const lower = name.toLowerCase();
  if (
    lower.includes("multiplex") ||
    lower.includes("mall") ||
    lower.includes("cineplex") ||
    lower.includes("cinepride") ||
    lower.includes("cinemart") ||
    lower.includes("cinemas")
  ) {
    return "MULTIPLEX";
  }
  return "SINGLE_SCREEN";
}

export function extractFormatTags(name: string): string[] {
  const known = VENUE_FORMAT_TAGS_BY_CODE.get(toBmsVenueCode(name));
  if (known && known.length > 0) {
    return known;
  }

  const lower = name.toLowerCase();
  const tags: string[] = [];

  if (lower.includes("70mm")) tags.push("70MM");
  if (lower.includes("35mm")) tags.push("35MM");
  if (lower.includes("pcx")) tags.push("PCX");
  if (lower.includes("pxl")) tags.push("PXL");
  if (lower.includes("4dx")) tags.push("4DX");
  if (lower.includes("luxe")) tags.push("LUXE");
  if (lower.includes("epiq")) tags.push("EPIQ");
  if (lower.includes("insignia")) tags.push("Insignia");
  if (lower.includes("imax")) tags.push("IMAX");
  if (lower.includes("dolby cinema")) tags.push("Dolby Cinema");
  if (lower.includes("4k")) tags.push("4K Laser");
  else if (lower.includes("2k")) tags.push("2K");
  if (lower.includes("atmos")) tags.push("Dolby Atmos");
  else if (lower.includes("dolby 7.1") || lower.includes("dolby7.1"))
    tags.push("Dolby 7.1");
  else if (lower.includes("dolby")) tags.push("Dolby Digital");
  if (lower.includes("dts-x")) tags.push("DTS-X");
  else if (lower.includes("dts")) tags.push("DTS");

  if (tags.length === 0) {
    tags.push("Digital");
  }

  return tags;
}

export function mapBmsApiTheatresToOptions(
  rows: BmsApiTheatreRow[]
): TheatreOption[] {
  return rows.map((row) => {
    const detected = detectLocality(row.name);
    const locality =
      (row.locality as Exclude<TheatreLocality, "ALL"> | undefined) ||
      detected.locality;
    const localityLabel = row.localityLabel || detected.localityLabel;
    const venueType =
      (row.venueType as TheatreVenueType | undefined) ||
      detectVenueType(row.name, locality);
    const hasCustomTags =
      row.formatTags &&
      row.formatTags.length > 0 &&
      !(row.formatTags.length === 1 && row.formatTags[0] === "Digital");
    const formatTags = hasCustomTags
      ? row.formatTags!
      : extractFormatTags(row.name);
    const keywords =
      row.keywords && row.keywords.length > 0
        ? row.keywords
        : [row.bmsVenueCode, row.normalizedName];

    return {
      id: row.bmsVenueCode || row.id,
      city: (row.city === "bengaluru" ? "bengaluru" : "hyderabad") as CityCode,
      name: row.name,
      area: row.areaOrLocality || (row.city === "bengaluru" ? "Bengaluru" : "Hyderabad"),
      locality,
      localityLabel,
      venueType,
      formatTags,
      keywords,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
    };
  });
}
