import { PrismaClient } from "@prisma/client";
import { DISTRICT_THEATRES } from "../shared/src/data/district-theatres";

const prisma = new PrismaClient();

async function main() {
  console.info(
    `Seeding ${DISTRICT_THEATRES.length} District Hyderabad theatres...`
  );

  // Remove only stale Hyderabad slugs no longer in the verified District list
  await prisma.theatre.deleteMany({
    where: {
      city: "hyderabad",
      slug: { notIn: DISTRICT_THEATRES.map((t) => t.id) },
    },
  });

  for (let i = 0; i < DISTRICT_THEATRES.length; i++) {
    const t = DISTRICT_THEATRES[i];
    await prisma.theatre.upsert({
      where: {
        city_slug: {
          city: "hyderabad",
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
      },
      create: {
        city: "hyderabad",
        slug: t.id,
        name: t.name,
        area: t.area,
        locality: t.locality,
        localityLabel: t.localityLabel,
        venueType: t.venueType,
        sortOrder: i,
        formatTags: t.formatTags,
        keywords: t.keywords,
      },
    });
  }

  console.info("Done seeding District Hyderabad theatre catalog.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
