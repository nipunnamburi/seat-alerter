import { readFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function splitSqlStatements(sql: string): string[] {
  const cleaned = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  const statements: string[] = [];
  let current = "";
  let inSingleQuote = false;
  let inDollarQuote = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (!inSingleQuote && ch === "$" && next === "$") {
      inDollarQuote = !inDollarQuote;
      current += "$$";
      i += 1;
      continue;
    }

    if (!inDollarQuote && ch === "'") {
      if (inSingleQuote && next === "'") {
        current += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }

    if (!inSingleQuote && !inDollarQuote && ch === ";") {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = "";
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

async function main() {
  const sqlPath = path.resolve(
    process.cwd(),
    "prisma/migrations/001_add_bms_tables.sql"
  );
  const rawSql = await readFile(sqlPath, "utf8");
  const statements = splitSqlStatements(rawSql);

  console.info(
    `Applying ${statements.length} SQL statements from 001_add_bms_tables.sql...`
  );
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
