import { PrismaClient } from "@prisma/client";
import {
  BENGALURU_BMS_THEATRES,
  BENGALURU_DISTRICT_THEATRES,
} from "../shared/src/data/bengaluru-theatres";

const prisma = new PrismaClient();

const BMS_BENGALURU_CINEMAS_URL = "https://in.bookmyshow.com/bengaluru/cinemas";

function toNormalizedName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Idempotent seed script for verified Bengaluru venues, keeping District (`Theatre`)
 * and BookMyShow (`bms_theatres`) strictly separate and scoped to `city = "bengaluru"`.
 * Never modifies or deletes any Hyderabad rows.
 */
async function main() {
  console.info(
    `Seeding ${BENGALURU_DISTRICT_THEATRES.length} District Bengaluru theatres & ${BENGALURU_BMS_THEATRES.length} BookMyShow Bengaluru theatres...`
  );

  // Remove any obsolete starter Bengaluru rows not in the verified District list
  await prisma.theatre.deleteMany({
    where: {
      city: "bengaluru",
      slug: { notIn: BENGALURU_DISTRICT_THEATRES.map((t) => t.id) },
    },
  });

  // 1. District Bengaluru theatres
  for (let i = 0; i < BENGALURU_DISTRICT_THEATRES.length; i++) {
    const t = BENGALURU_DISTRICT_THEATRES[i];
    await prisma.theatre.upsert({
      where: {
        city_slug: {
          city: "bengaluru",
          slug: t.id,
        },
      },
      update: {
        name: t.name,
        area: t.area,
        locality: t.locality,
        localityLabel: t.localityLabel,
        venueType: t.venueType,
        sortOrder: i,
        formatTags: t.formatTags,
        keywords: t.keywords,
        latitude: t.latitude ?? null,
        longitude: t.longitude ?? null,
      },
      create: {
        city: "bengaluru",
        slug: t.id,
        name: t.name,
        area: t.area,
        locality: t.locality,
        localityLabel: t.localityLabel,
        venueType: t.venueType,
        sortOrder: i,
        formatTags: t.formatTags,
        keywords: t.keywords,
        latitude: t.latitude ?? null,
        longitude: t.longitude ?? null,
      },
    });
  }

  // Mark obsolete starter Bengaluru BMS rows inactive (do not drop subscriptions)
  await prisma.bmsTheatre.updateMany({
    where: {
      city: "bengaluru",
      bmsVenueCode: { notIn: BENGALURU_BMS_THEATRES.map((t) => t.id) },
    },
    data: { isActive: false },
  });

  // 2. BookMyShow Bengaluru theatres
  for (let i = 0; i < BENGALURU_BMS_THEATRES.length; i++) {
    const t = BENGALURU_BMS_THEATRES[i];
    const normalizedName = toNormalizedName(t.name);

    await prisma.bmsTheatre.upsert({
      where: {
        city_bmsVenueCode: {
          city: "bengaluru",
          bmsVenueCode: t.id,
        },
      },
      update: {
        name: t.name,
        normalizedName,
        areaOrLocality: t.area,
        locality: t.locality,
        localityLabel: t.localityLabel,
        venueType: t.venueType,
        sortOrder: i,
        formatTags: t.formatTags,
        keywords: t.keywords,
        latitude: t.latitude ?? null,
        longitude: t.longitude ?? null,
        sourceUrl: BMS_BENGALURU_CINEMAS_URL,
        isActive: true,
      },
      create: {
        city: "bengaluru",
        bmsVenueCode: t.id,
        name: t.name,
        normalizedName,
        areaOrLocality: t.area,
        locality: t.locality,
        localityLabel: t.localityLabel,
        venueType: t.venueType,
        sortOrder: i,
        formatTags: t.formatTags,
        keywords: t.keywords,
        latitude: t.latitude ?? null,
        longitude: t.longitude ?? null,
        sourceUrl: BMS_BENGALURU_CINEMAS_URL,
        isActive: true,
      },
    });
  }

  console.info(
    `Done seeding Bengaluru: ${BENGALURU_DISTRICT_THEATRES.length} District + ${BENGALURU_BMS_THEATRES.length} BookMyShow venues (Hyderabad untouched).`
  );
}

main()
  .catch((err) => {
    console.error("Bengaluru seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
