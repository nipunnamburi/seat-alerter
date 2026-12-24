import type { DistrictShowOption } from "./types";
import catalogueData from "./auditorium-catalogue.json";

interface AuditoriumSpecs {
  auditorium: string;
  aspectRatio: string;
  audio: string;
  premiumFormat?: string;
  projection?: string;
}

const catalogue: Record<string, AuditoriumSpecs[]> = catalogueData;

// Stable District cinema IDs map its booking names to the published catalogue.
const districtVenues: Record<string, string> = {
  "1039848": "mythri vimal 70mm",
  "1102147": "mythri shiva ganga",
  "1041684": "asian mukta a2 cinemas, konark 70mm",
  "1018796": "svc eeshwar attapur",
  "1102657": "cine town indra nagendra",
  "1020777": "inox maheshwari parmeshwari mall",
  "1101081": "roongta cinemas: nampally",
  "1102309": "kumar 70mm",
  "1022247": "inox odeon mall",
  "1102120": "ganesh 70mm",
  "1065724": "devi 70mm",
  "1065725": "sudarshan 35mm",
  "1020781": "inox sattva necklace mall",
  "1022282": "pvr irrum manzil",
  "9291": "rajdhani deluxe",
  "1102514": "rajdhani 70mm",
  "731": "sree sai raja",
  "1102292": "sree ramana 70mm",
  "36376": "sree ramana gold",
  "1102119": "anjali movie max",
  "1020776": "inox gvk one",
  "1022281": "pvr next galleria mall",
  "1022283": "pvr musarambagh",
  "1022251": "pvr central mall, panjagutta",
  "3870": "cinepolis sudha cinemas",
  "4503": "metro theatre",
  "1039851": "mythri megha theatre",
  "1022256": "pvr rk cineplex",
  "1041449": "svc cinemas yadagiri 70mm",
  "183": "miraj shalini shivani",
  "1040594": "movietime cinemas: sky mall",
  "9123": "cinepolis dsl virtue mall",
  "13958": "svc sri lakshmi theatre",
  "1088830": "aradhana 70mm",
  "1977": "cinepolis mantra mall",
  "25026": "miraj cinemas raghavendra",
  "1020782": "inox ashoka one mall",
  "1102157": "pvr lakeshore mall",
  "9478": "lakshmi kala mandir",
  "1078025": "nartaki theatre, alwal",
  "9338": "miraj cinemas: a2a central mall",
  "733": "sri krishna 70mm uppal",
  "126": "cinepolis ccpl mall, malkajgiri",
  "1102630": "pvr hsr arc",
  "1084596": "uk cineplex: nacharam",
  "1039952": "cinepolis tnr north city",
  "1022285": "pvr preston prime",
  "52274": "moviemax amr, ecil",
  "1022263": "pvr superplex inorbit",
  "4496": "sushma theatre",
  "1022280": "pvr icon hitech",
  "7543": "mythri sampurna 70mm",
  "1030419": "inox prism mall",
  "1022290": "pvr atrium mall",
  "1099532": "miraj cinemas anand mall movies",
  "1101585": "bhujanga 70mm",
  "56048": "svc shiva shakti theatre",
  "124": "cinepolis lulu mall",
  "1040670": "platinum movietime: gachibowli",
  "1022267": "pvr nexus mall",
  "1022248": "inox smr vinay metro mall",
  "1046654": "sree sai puja 70mm",
  "24951": "miraj cinemas cine town",
  "1041683": "asian mukta a2 mjr square",
  "1020780": "inox gsm mall",
  "1102459": "sri prema 70mm",
  "10249": "miraj cinemas geeta",
  "1039849": "mythri jagadamba theatre",
  "14166": "sangeetha theatre, rc puram",
  "1102249": "sri venkateswara, patancheru",
  "1102357": "santosh theatre",
};

// Verified BookMyShow venue codes for names that differ from the guide.
const bookMyShowVenues: Record<string, string> = {
  PRHN: "prasads multiplex",
  AMBH: "amb cinemas",
  ACAS: "aaa cinemas: ameerpet",
  ALUC: "allu cinemas",
  ACEV: "art cinemas",
  MMCA: "miraj cinemas cine town",
  AACN: "aparna cinemas: nallagandla",
  PVFS: "pvr nexus mall",
  MMAH: "moviemax amr, ecil",
  CTNR: "cinepolis tnr north city",
  ILKS: "pvr lakeshore mall",
  CPMH: "cinepolis lulu mall",
  CVMU: "cineverse multiplex: uppal",
  IGMH: "inox gsm mall",
  GPRH: "gpr multiplex nizampet",
  ASHN: "asian cinemart: rc puram",
  ABCS: "cinepolis dsl virtue mall",
  AMCA: "asian m cube mall: attapur",
  CPHY: "asian cineplanet, kompally",
  PNNG: "pvr next galleria mall",
  CMMA: "cinepolis mantra mall",
  PVTS: "pvr atrium mall",
  AKYJ: "inox ashoka one mall",
  ACHI: "asian sha & shahensha",
  ISTN: "inox sattva necklace mall",
  JJPP: "jp cinemas: chanda nagar",
  ARMH: "asian radhika multiplex, ecil",
  PIIC: "pvr superplex inorbit",
  PVTP: "pvr preston prime",
  SNKH: "asian mukta a2 sensation cinema",
  IOMH: "inox odeon mall",
  APNS: "aparna cinemas: shamshabad",
  MCSS: "miraj shalini shivani",
  PIMH: "pvr irrum manzil",
  PVHM: "pvr icon hitech",
  MRAA: "miraj cinemas: a2a central mall",
  IPRS: "inox prism mall",
  MRAD: "miraj cinemas anand mall movies",
  MRRG: "miraj cinemas raghavendra",
  PVUM: "pvr musarambagh",
  PVYH: "pvr central mall, panjagutta",
  MRGT: "miraj cinemas geeta",
  INHY: "inox gvk one",
  IVNM: "inox smr vinay metro mall",
  DVRR: "devi 70mm",
  PRCX: "pvr rk cineplex",
  INMH: "inox maheshwari parmeshwari mall",
  CPCL: "cinepolis ccpl mall, malkajgiri",
  UKCC: "uk cineplex: nacharam",
  VRKC: "indra venkataramana padmavati cinema",
  MTHY: "platinum movietime: gachibowli",
  TVHY: "tivoli cinemas",
  PSMJ: "movietime cinemas: sky mall",
  STHD: "cinepolis sudha cinemas",
  TRHY: "asian tarakarama cineplex",
  CPLK: "connplex cinemas: mpm mall",
  RKMH: "rama krishna 70mm",
  RCNH: "roongta cinemas: nampally",
  SRCH: "sree ramana gold",
  MCBH: "metro theatre",
  PRHC: "pvr hsr arc",
  ACPM: "asian lakshmikala cinepride",
  MCKT: "mahalaxmi complex kothapet",
  SART: "saptagiri 70mm",
};

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const screenNumber = (value: string) => value.match(/\b(?:audi(?:torium)?|screen)\s*0*(\d+)\b/i)?.[1];

function findVenue(show: Pick<DistrictShowOption, "cinemaName" | "id" | "bookingUrl" | "catalogueCinemaId">): string | undefined {
  const cinemaId = new URL(show.bookingUrl).searchParams.get("encsessionid")?.split("-")[0];
  const mapped = districtVenues[show.catalogueCinemaId || cinemaId || show.id.split(":")[0]] || bookMyShowVenues[show.id.split(":")[0]];
  if (mapped && catalogue[mapped]) return mapped;
  const name = normalize(show.cinemaName);
  if (name.includes("mythri") && name.includes("ranga")) return "mythri ranga cinemas";
  if (name.includes("mythri") && name.includes("vimal")) return "mythri vimal 70mm";
  const candidates = Object.keys(catalogue).filter(key => {
    const normalized = normalize(key);
    return name === normalized || name.startsWith(normalized + " ");
  });
  const exact = candidates.find(key => normalize(key) === name);
  if (exact) return exact;
  return candidates.length === 1 ? candidates[0] : undefined;
}

function officialFormat(label: string | undefined): string | undefined {
  const normalized = label?.replace(/P\[XL\]/i, "PXL").trim();
  return normalized?.match(/\b(?:PXL|PCX|IMAX(?: Laser)?|Dolby Cinema|Macro XE|EPIQ|4DX|HDR by Barco|Luxon LED|ScreenX|Onyx)\b/i)?.[0];
}

export function getAuditoriumSpecs(show: Pick<DistrictShowOption, "id" | "cinemaName" | "screen" | "premiumLabel" | "bookingUrl" | "catalogueCinemaId">): AuditoriumSpecs {
  const venue = findVenue(show);
  const screens = venue ? catalogue[venue] : [];
  const label = show.screen?.trim() || "";
  const number = screenNumber(label);
  const screenAlias = venue === "cine town indra nagendra" ? label.replace(/\s*70\s*mm/i, "") : label;
  const exact = screenAlias && screens.find(screen => normalize(screen.auditorium) === normalize(screenAlias));
  const branded = venue === "cinepolis tnr north city" && /macro\s*xe/i.test(label)
    ? screens.find(screen => screen.premiumFormat === "Macro XE") : undefined;
  const numbered = number && screens.filter(screen => screenNumber(screen.auditorium) === number);
  const matched = exact || branded || (numbered && numbered.length === 1 ? numbered[0] : undefined)
    || (screens.length === 1 && (!number || number === "1") ? screens[0] : undefined);

  // Keep the few detailed, screen-specific values already independently checked.
  const lakeshorePxl = venue === "pvr lakeshore mall" && number === "6";
  const vimal = venue === "mythri vimal 70mm" && Boolean(matched);
  const ranga = venue === "mythri ranga cinemas" && Boolean(matched);
  return {
    auditorium: label || matched?.auditorium || "Auditorium not yet published",
    aspectRatio: lakeshorePxl ? "1.89:1 (Flat)" : ranga ? "2.10:1 (reported hybrid ratio)" : matched?.aspectRatio || "Unknown",
    audio: lakeshorePxl ? "Dolby Atmos · 32 channels" : (vimal || ranga) ? "Dolby Atmos · 64 channels" : matched?.audio || "Unknown",
    projection: lakeshorePxl || vimal ? "4K RGB Laser" : matched?.projection,
    premiumFormat: officialFormat(show.premiumLabel) || matched?.premiumFormat,
  };
}
