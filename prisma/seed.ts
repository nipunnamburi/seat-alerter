import { PrismaClient } from "@prisma/client";
import { DISTRICT_THEATRES } from "../src/data/district-theatres";

const prisma = new PrismaClient();

async function main() {
  console.info(
    `Seeding ${DISTRICT_THEATRES.length} District Hyderabad theatres...`
  );

  // Remove any legacy theatre slugs no longer in the verified 42-theatre District list
  await prisma.theatre.deleteMany({
    where: {
      slug: { notIn: DISTRICT_THEATRES.map((t) => t.id) },
    },
  });

  for (let i = 0; i < DISTRICT_THEATRES.length; i++) {
    const t = DISTRICT_THEATRES[i];
    await prisma.theatre.upsert({
      where: { slug: t.id },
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
