import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

interface SeedBmsTheatreInput {
  name: string;
  areaOrLocality: string;
  bmsVenueCode?: string;
  sourceUrl?: string;
}

const BMS_HYDERABAD_CINEMAS_URL = "https://in.bookmyshow.com/hyderabad/cinemas";

function toVenueCode(name: string): string {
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

/**
 * Exact 96 Hyderabad venue names as listed on BookMyShow's Hyderabad cinemas directory.
 * Original spelling, capitalization, numbers, and punctuation are preserved verbatim.
 */
export const BMS_HYDERABAD_THEATRES_SEED: SeedBmsTheatreInput[] = [
  { name: "AMB Cinemas: Gachibowli", areaOrLocality: "Gachibowli" },
  { name: "Prasads Multiplex: Hyderabad", areaOrLocality: "Khairtabad" },
  { name: "Asian Lakshmikala Cinepride: Moosapet", areaOrLocality: "Moosapet" },
  { name: "ALLU Cinemas: Kokapet", areaOrLocality: "Kokapet" },
  { name: "ART CINEMAS: Vanasthalipuram", areaOrLocality: "Vanasthalipuram" },
  { name: "Aparna Cinemas: Nallagandla", areaOrLocality: "Nallagandla" },
  { name: "AAA Cinemas: Ameerpet", areaOrLocality: "Ameerpet" },
  { name: "PVR: Nexus Mall Kukatpally, Hyderabad", areaOrLocality: "Kukatpally" },
  { name: "Cinepolis: TNR North City, Suchitra, Hyderabad", areaOrLocality: "Suchitra" },
  { name: "Sree Ramulu 70mm 4K Laser: Moosapet", areaOrLocality: "Moosapet" },
  { name: "Miraj Cinemas: CineTown, Miyapur", areaOrLocality: "Miyapur" },
  { name: "PVR Lakeshore PXL 4K Laser ATMOS DTS-X Y Junction", areaOrLocality: "Kukatpally" },
  { name: "MovieMax: AMR, ECIL Secunderabad", areaOrLocality: "ECIL" },
  { name: "INOX: GSM Mall, Hyderabad", areaOrLocality: "Madinaguda" },
  { name: "Cinepolis: Lulu Mall, Hyderabad", areaOrLocality: "Kukatpally" },
  { name: "Sai Ranga70MM 4KLaser Dolby7.1 AirCooled: Miyapur", areaOrLocality: "Miyapur" },
  { name: "Cineverse Multiplex: Uppal", areaOrLocality: "Uppal" },
  { name: "GPR Multiplex: Nizampet, Hyderabad", areaOrLocality: "Nizampet" },
  { name: "Bhramaramba 70MM A/C 4K Dolby: Kukatpally", areaOrLocality: "Kukatpally" },
  { name: "Mallikarjuna 70mm A/C DTS: Kukatpally", areaOrLocality: "Kukatpally" },
  { name: "Asian Cinemart: RC Puram", areaOrLocality: "RC Puram" },
  { name: "Cinepolis: DSL Virtue Mall Uppal, Hyderabad", areaOrLocality: "Uppal" },
  { name: "Gokul 70MM 4K DTS: Erragadda", areaOrLocality: "Erragadda" },
  { name: "Asian M Cube Mall: Attapur", areaOrLocality: "Attapur" },
  { name: "PVR: Atrium Gachibowli, Hyderabad", areaOrLocality: "Gachibowli" },
  { name: "PVR: Next Galleria Mall, Panjagutta", areaOrLocality: "Panjagutta" },
  { name: "Sandhya 70MM 4K Dolby Atmos: RTC X Roads", areaOrLocality: "RTC X Roads" },
  { name: "Arjun 70MM: Kukatpally", areaOrLocality: "Kukatpally" },
  { name: "Asian Cineplanet Multiplex: Kompally", areaOrLocality: "Kompally" },
  { name: "Sri Sai Ram 70mm A/C 4k RGB Dolby 7.1:Malkajgiri", areaOrLocality: "Malkajgiri" },
  { name: "INOX: Ashoka One, 4K LASER Dolby ATMOS: Kukatpally", areaOrLocality: "Kukatpally" },
  { name: "PVR: Preston, Gachibowli Hyderabad", areaOrLocality: "Gachibowli" },
  { name: "INOX: Sattva Necklace Mall, Kavadiguda", areaOrLocality: "Kavadiguda" },
  { name: "Sandhya 35mm 4k Laser & Dolby Atmos: RTC X Roads", areaOrLocality: "RTC X Roads" },
  { name: "JP Cinemas: Chandanagar", areaOrLocality: "Chandanagar" },
  { name: "Cinepolis: Mantra Mall, Attapur", areaOrLocality: "Attapur" },
  { name: "BR Hitech 70mm: Madhapur", areaOrLocality: "Madhapur" },
  { name: "PVR Superplex Inorbit: LUXE, PXL, 4DX: Cyberabad", areaOrLocality: "Madhapur" },
  { name: "INOX: Odeon 4K, LASER, ATMOS, DTS-X: RTC X Roads", areaOrLocality: "RTC X Roads" },
  { name: "Aparna Cinemas: Shamshabad", areaOrLocality: "Shamshabad" },
  { name: "Asian Sha & Shahensha: Chintal", areaOrLocality: "Chintal" },
  { name: "PVR: Irrum Manzil, Hyderabad", areaOrLocality: "Khairtabad" },
  { name: "Asian Radhika Multiplex: ECIL", areaOrLocality: "ECIL" },
  { name: "INOX: Prism Mall, Hyderabad", areaOrLocality: "Gachibowli" },
  { name: "PVR ICON: Hitech, Madhapur, Hyderabad", areaOrLocality: "Madhapur" },
  { name: "Asian Mukta A2 Sensation Cinema: Kairathabad", areaOrLocality: "Khairtabad" },
  { name: "Miraj Cinemas: Anand Mall and Movies, Narsingi", areaOrLocality: "Narsingi" },
  { name: "PVR: Musarambagh, Hyderabad", areaOrLocality: "Musarambagh" },
  { name: "Asian Jyothi: RC Puram", areaOrLocality: "RC Puram" },
  { name: "Sudarshan 35MM 4k Laser & Dolby Atmos: RTC X Roads", areaOrLocality: "RTC X Roads" },
  { name: "Miraj Cinemas: Shalini Shivani, Kothapet", areaOrLocality: "Kothapet" },
  { name: "Miraj Cinemas: A2A Central Mall, Balanagar", areaOrLocality: "Balanagar" },
  { name: "Asian Super Cinema: Balapur", areaOrLocality: "Balapur" },
  { name: "PVR: Central Mall, Panjagutta", areaOrLocality: "Panjagutta" },
  { name: "INOX GVK One, Banjara Hills: Hyderabad", areaOrLocality: "Banjara Hills" },
  { name: "Asian Rajya Lakshmi: Uppal", areaOrLocality: "Uppal" },
  { name: "Vijetha 70MM 4k Atmos: Borabanda", areaOrLocality: "Borabanda" },
  { name: "INOX: SMR Vinay Metro Mall, Dolby ATMOS: Miyapur", areaOrLocality: "Miyapur" },
  { name: "PVR: RK Cineplex, Hyderabad", areaOrLocality: "Banjara Hills" },
  { name: "Mahalaxmi Complex: Kothapet", areaOrLocality: "Kothapet" },
  { name: "Miraj Cinemas: Raghavendra, Malkajgiri", areaOrLocality: "Malkajgiri" },
  { name: "Miraj Cinemas: Geeta, Chandanagar", areaOrLocality: "Chandanagar" },
  { name: "INOX: Maheshwari Parmeshwari Mall, Kachiguda", areaOrLocality: "Kachiguda" },
  { name: "Devi 70MM 4K Laser & Dolby Atmos: RTC X Roads", areaOrLocality: "RTC X Roads" },
  { name: "Cinepolis: CCPL Mall Malkajgiri, Hyderabad", areaOrLocality: "Malkajgiri" },
  { name: "Platinum Movietime Cinema: Gachibowli SLN Terminus", areaOrLocality: "Gachibowli" },
  { name: "Vyjayanthi Cinema A/C 2K: Nacharam", areaOrLocality: "Nacharam" },
  { name: "Asian Mukund Cinema: Medchal", areaOrLocality: "Medchal" },
  { name: "UK Cineplex: Nacharam, Hyderabad", areaOrLocality: "Nacharam" },
  { name: "Tivoli Cinemas: Secunderabad", areaOrLocality: "Secunderabad" },
  { name: "VLS Sridevi 2K A/C Dts: Chilakalguda", areaOrLocality: "Chilakalguda" },
  { name: "Asian Tarakarama Cineplex: Kachiguda", areaOrLocality: "Kachiguda" },
  { name: "Movietime Cinemas: SKY Mall, Erragadda X Road", areaOrLocality: "Erragadda" },
  { name: "Sushma 2K Dolby Digital Cinema: Vanasthalipuram", areaOrLocality: "Vanasthalipuram" },
  { name: "Alankar (Pratap Theatre): Langer House", areaOrLocality: "Langer House" },
  { name: "Cinepolis: Sudha Cinemas, Hyderabad", areaOrLocality: "Shalibanda" },
  { name: "Prashant Cinema: Secunderabad (Newly Renovated)", areaOrLocality: "Secunderabad" },
  { name: "Sri Krishna 70MM: Uppal", areaOrLocality: "Uppal" },
  { name: "CONNPLEX Luxuriance Cinemas: Mpm Mall, Banjara Hil", areaOrLocality: "Banjara Hills" },
  { name: "Bhujanga 70MM: Jeedimetla", areaOrLocality: "Jeedimetla" },
  { name: "Sree Ramana 70MM 4K Laser & Dolby 7.1: Amberpet", areaOrLocality: "Amberpet" },
  { name: "ROONGTA CINEMAS: NOVUM, NAMPALLY", areaOrLocality: "Nampally" },
  { name: "Ramakrishna 35mm: Abids", areaOrLocality: "Abids" },
  { name: "Rama Krishna 70mm: Abids", areaOrLocality: "Abids" },
  { name: "Sree Ramana Gold 4K & Dolby 7.1: Amberpet", areaOrLocality: "Amberpet" },
  { name: "Aradhana Theatre: Hyderabad", areaOrLocality: "Tarnaka" },
  { name: "Sree Sai Raja Theatre: Musheerabad", areaOrLocality: "Musheerabad" },
  { name: "Lakshmi Kala Mandir: Alwal", areaOrLocality: "Alwal" },
  { name: "Laxmi 70MM A/C LASER DOLBY 7.1: Shamshabad", areaOrLocality: "Shamshabad" },
  { name: "Kumar Theatre: Kachiguda", areaOrLocality: "Kachiguda" },
  { name: "Santosh Theatre: Ibrahimpatnam", areaOrLocality: "Ibrahimpatnam" },
  { name: "Saptagiri 70MM 4K & Dolby Digital: RTC X Roads", areaOrLocality: "RTC X Roads" },
  { name: "Metro Cinema: Bahadurpura", areaOrLocality: "Bahadurpura" },
  { name: "PVR: HSR ARC Hyderabad", areaOrLocality: "Uppal" },
  { name: "Sri Krishna Theatre: Aliabad (Shameerpet)", areaOrLocality: "Aliabad" },
  { name: "Yakut Mahal Theater: Yakutpura", areaOrLocality: "Yakutpura" },
];

async function main() {
  console.info(
    `Seeding ${BMS_HYDERABAD_THEATRES_SEED.length} BookMyShow Hyderabad theatres...`
  );

  for (const item of BMS_HYDERABAD_THEATRES_SEED) {
    const venueCode = item.bmsVenueCode || toVenueCode(item.name);
    const normalizedName = toNormalizedName(item.name);
    const sourceUrl = item.sourceUrl || BMS_HYDERABAD_CINEMAS_URL;

    await prisma.$executeRaw`
      INSERT INTO bms_theatres (
        bms_venue_code,
        name,
        normalized_name,
        area_or_locality,
        source_url,
        is_active,
        updated_at
      )
      VALUES (
        ${venueCode},
        ${item.name},
        ${normalizedName},
        ${item.areaOrLocality},
        ${sourceUrl},
        true,
        now()
      )
      ON CONFLICT (bms_venue_code) DO UPDATE SET
        name = EXCLUDED.name,
        normalized_name = EXCLUDED.normalized_name,
        area_or_locality = EXCLUDED.area_or_locality,
        source_url = EXCLUDED.source_url,
        is_active = true,
        updated_at = now()
    `;
  }

  console.info(
    `Done seeding ${BMS_HYDERABAD_THEATRES_SEED.length} BookMyShow Hyderabad theatres.`
  );
}

main()
  .catch((err) => {
    console.error("BMS seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
