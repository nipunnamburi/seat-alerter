import { PrismaClient } from "@prisma/client";
import { KUKATPALLY_20KM_THEATRES } from "../src/data/hyderabad-theatres";

const prisma = new PrismaClient();

async function main() {
  console.info(
    `Seeding ${KUKATPALLY_20KM_THEATRES.length} Hyderabad theatres within 20 km of Kukatpally...`
  );

  for (const t of KUKATPALLY_20KM_THEATRES) {
    await prisma.theatre.upsert({
      where: { slug: t.id },
      update: {
        name: t.name,
        area: t.area,
        distanceKm: t.distanceKm,
        zone: t.zone,
        zoneLabel: t.zoneLabel,
        venueType: t.venueType,
        formatTags: t.formatTags,
        keywords: t.keywords,
      },
      create: {
        slug: t.id,
        name: t.name,
        area: t.area,
        distanceKm: t.distanceKm,
        zone: t.zone,
        zoneLabel: t.zoneLabel,
        venueType: t.venueType,
        formatTags: t.formatTags,
        keywords: t.keywords,
      },
    });
  }

  console.info("Done seeding Kukatpally 20 km theatre catalog.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
