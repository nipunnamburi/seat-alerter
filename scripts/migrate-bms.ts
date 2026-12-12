import { readFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const sqlPath = path.resolve(
    process.cwd(),
    "prisma/migrations/001_add_bms_tables.sql"
  );
  const rawSql = await readFile(sqlPath, "utf8");

  // Split statements by semicolon while ignoring comments/empty chunks
  const statements = rawSql
    .split(/;\s*(?:\r?\n|$)/)
    .map((stmt) =>
      stmt
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim()
    )
    .filter(Boolean);

  console.info(`Applying ${statements.length} SQL statements from 001_add_bms_tables.sql...`);
  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }
  console.info("BookMyShow tables and indexes are up to date.");
}

main()
  .catch((err) => {
    console.error("BMS migration error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
