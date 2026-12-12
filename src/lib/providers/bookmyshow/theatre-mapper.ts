import type { TheatreLocality, TheatreOption, TheatreVenueType } from "@/types/alert";

export interface BmsApiTheatreRow {
  id: string;
  bmsVenueCode: string;
  name: string;
  normalizedName: string;
  areaOrLocality: string | null;
}

function detectLocality(name: string): {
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
    lower.startsWith("cineverse ")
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

function detectVenueType(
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

function extractFormatTags(name: string): string[] {
  const lower = name.toLowerCase();
  const tags: string[] = [];

  if (lower.includes("70mm")) tags.push("70MM");
  if (lower.includes("35mm")) tags.push("35MM");
  if (lower.includes("pcx")) tags.push("PCX");
  if (lower.includes("pxl")) tags.push("PXL");
  if (lower.includes("4dx")) tags.push("4DX");
  if (lower.includes("luxe")) tags.push("LUXE");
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
    const { locality, localityLabel } = detectLocality(row.name);
    return {
      id: row.id,
      name: row.name,
      area: row.areaOrLocality || "Hyderabad",
      locality,
      localityLabel,
      venueType: detectVenueType(row.name, locality),
      formatTags: extractFormatTags(row.name),
      keywords: [row.bmsVenueCode, row.normalizedName],
    };
  });
}
