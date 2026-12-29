import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { db } from '../db/index';
import { accounts } from '../db/schema';
import { importStatement } from './import-statement';

const flags = process.argv.slice(2).filter((arg) => arg.startsWith('--'));
const [filePath, accountName] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));

if (!filePath) {
  console.error('Usage: pnpm import:file <path to CSV, OFX or QFX> ["Account display name"] [--yes] [--flip]');
  process.exit(1);
}

try {
  const allAccounts = await db.select().from(accounts);
  const account = accountName
    ? allAccounts.find((a) => a.displayName === accountName)
    : allAccounts.length === 1
      ? allAccounts[0]
      : undefined;

  if (!account) {
    const names = allAccounts.map((a) => `"${a.displayName}"`).join(', ') || 'none (run pnpm db:seed)';
    throw new Error(`Pick an account by name as the second argument. Accounts: ${names}`);
  }

  const result = await importStatement(account.id, path.basename(filePath), readFileSync(path.resolve(filePath)), {
    confirmed: flags.includes('--yes') || flags.includes('--flip'),
    flipAmounts: flags.includes('--flip'),
  });

  if (result.status === 'needs_confirmation') {
    console.log('Nothing was saved yet. Please check:');
    for (const warning of result.warnings) console.log(`  - ${warning}`);
    console.table(result.sample.map((t) => ({ ...t, amountCents: (t.amountCents / 100).toFixed(2) })));
    console.log('Negative should mean money out. Run again with --yes to save, or --flip to swap the signs and save.');
  } else {
    console.log(`Imported into "${account.displayName}" (${result.format}):`);
    console.log(`  ${result.insertedRows} new transactions saved`);
    console.log(`  ${result.duplicateRows} skipped as duplicates of earlier imports`);
    console.log(`  ${result.rejectedRows} rows rejected (see imports.rejected_rows)`);
  }
} catch (error) {
  console.error('Import failed:', (error as Error).message);

  const cause = (error as Error).cause as { message?: string; code?: string } | undefined;
  if (cause) {
    console.error('Cause:', cause.message ?? cause.code ?? cause);
    console.error(hintFor(cause));
  }
  process.exitCode = 1;
} finally {
  await db.$client.end();
}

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
