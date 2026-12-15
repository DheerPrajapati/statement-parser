// Import a statement file from the command line.
// Run from backend/:
//   pnpm import:csv samples/2026-12-13_transaction_download.csv
//   pnpm import:csv samples/file.csv "Capital One Venture X"    (only needed if you have more than one Capital One account)
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from '../db/index';
import { accounts } from '../db/schema';
import { importStatement } from './import-statement';

const filePath = process.argv[2];
const accountName = process.argv[3]; // optional

if (!filePath) {
  console.error('Usage: pnpm import:csv <path to CSV> ["Account display name"]');
  process.exit(1);
}

try {
  // Find which account this statement belongs to.
  const capitalOneAccounts = await db.select().from(accounts).where(eq(accounts.institution, 'capital_one'));

  let account;
  if (accountName) {
    account = capitalOneAccounts.find((a) => a.displayName === accountName);
  } else if (capitalOneAccounts.length === 1) {
    account = capitalOneAccounts[0];
  }

  if (!account) {
    const names = capitalOneAccounts.map((a) => `"${a.displayName}"`).join(', ') || 'none (run pnpm db:seed)';
    throw new Error(`Pick an account by name as the second argument. Capital One accounts: ${names}`);
  }

  const fileText = readFileSync(path.resolve(filePath), 'utf-8');
  const summary = await importStatement(account.id, path.basename(filePath), fileText);

  console.log(`Imported into "${account.displayName}":`);
  console.log(`  ${summary.insertedRows} new transactions saved`);
  console.log(`  ${summary.duplicateRows} skipped as duplicates of earlier imports`);
  console.log(`  ${summary.rejectedRows} rows rejected (see imports.rejected_rows)`);
} catch (error) {
  console.error('Import failed:', (error as Error).message);

  // Drizzle wraps database errors in its own "Failed query" error. The real reason
  // (database not running, table missing, wrong password...) is in `error.cause`.
  const cause = (error as Error).cause as { message?: string; code?: string } | undefined;
  if (cause) {
    console.error('Cause:', cause.message ?? cause.code ?? cause);
    console.error(hintFor(cause));
  }
  process.exitCode = 1;
} finally {
  // Close the database connection, or the script never exits.
  await db.$client.end();
}

/** Suggests a fix for the most common database errors. */
function hintFor(cause: { message?: string; code?: string }): string {
  const message = cause.message ?? '';
  if (cause.code === 'ECONNREFUSED' || message.includes('ECONNREFUSED')) {
    return 'Hint: Postgres isn\'t running. Start Docker Desktop, then run `pnpm db:up` from the repo root.';
  }
  if (cause.code === '42P01') {
    return 'Hint: the tables don\'t exist yet. Run `pnpm db:migrate` and then `pnpm db:seed` from backend/.';
  }
  if (cause.code === '28P01') {
    return 'Hint: wrong password. DATABASE_URL and POSTGRES_PASSWORD in backend/.env must match.';
  }
  if (cause.code === '3D000') {
    return 'Hint: the database doesn\'t exist. Check the database name at the end of DATABASE_URL.';
  }
  return '';
}
