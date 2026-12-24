import { PrismaClient } from "@prisma/client";
import {
  BMS_HYDERABAD_VENUES,
  detectLocality,
  detectVenueType,
  extractFormatTags,
  toBmsNormalizedName,
  toBmsVenueCode,
  type BmsSeedVenueInput,
} from "../shared/src/lib/providers/bookmyshow/theatre-mapper";

const prisma = new PrismaClient();

const BMS_HYDERABAD_CINEMAS_URL = "https://in.bookmyshow.com/hyderabad/cinemas";

export const BMS_HYDERABAD_THEATRES_SEED: BmsSeedVenueInput[] = BMS_HYDERABAD_VENUES;

async function main() {
  console.info(
    `Seeding ${BMS_HYDERABAD_THEATRES_SEED.length} BookMyShow Hyderabad theatres...`
  );

  for (let i = 0; i < BMS_HYDERABAD_THEATRES_SEED.length; i++) {
    const item = BMS_HYDERABAD_THEATRES_SEED[i];
    const venueCode = item.bmsVenueCode || toBmsVenueCode(item.name);
    const normalizedName = toBmsNormalizedName(item.name);
    const sourceUrl = item.sourceUrl || BMS_HYDERABAD_CINEMAS_URL;
    const { locality, localityLabel } = detectLocality(item.name);
    const venueType = detectVenueType(item.name, locality);
    const formatTags =
      item.formatTags && item.formatTags.length > 0
        ? item.formatTags
        : extractFormatTags(item.name);
    const keywords = Array.from(
      new Set([
        venueCode,
        item.areaOrLocality.toLowerCase(),
        ...normalizedName.split(" ").filter((w) => w.length >= 3),
      ])
    );

    await prisma.$executeRaw`
      INSERT INTO bms_theatres (
        city,
        bms_venue_code,
        name,
        normalized_name,
        area_or_locality,
        locality,
        locality_label,
        venue_type,
        sort_order,
        format_tags,
        keywords,
        source_url,
        is_active,
        updated_at
      )
      VALUES (
        'hyderabad',
        ${venueCode},
        ${item.name},
        ${normalizedName},
        ${item.areaOrLocality},
        ${locality},
        ${localityLabel},
        ${venueType},
        ${i},
        ${formatTags}::text[],
        ${keywords}::text[],
        ${sourceUrl},
        true,
        now()
      )
      ON CONFLICT (city, bms_venue_code) DO UPDATE SET
        name = EXCLUDED.name,
        normalized_name = EXCLUDED.normalized_name,
        area_or_locality = EXCLUDED.area_or_locality,
        locality = EXCLUDED.locality,
        locality_label = EXCLUDED.locality_label,
        venue_type = EXCLUDED.venue_type,
        sort_order = EXCLUDED.sort_order,
        format_tags = EXCLUDED.format_tags,
        keywords = EXCLUDED.keywords,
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
