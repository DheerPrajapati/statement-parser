// Print what the parser makes of a real statement, without touching the database.
// Run from backend/: pnpm parse:preview samples/2026-12-13_transaction_download.csv
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseCapitalOneCsv } from './capital-one-csv';

const file = process.argv[2];
if (!file) {
  console.error('Usage: pnpm parse:preview <path to CSV>   (e.g. samples/your-file.csv)');
  process.exit(1);
}

const { format, transactions, rejected } = parseCapitalOneCsv(readFileSync(path.resolve(file), 'utf-8'));
console.log(`format: ${format}, ${transactions.length} transactions, ${rejected.length} rejected`);
console.table(
  transactions.map(({ transactionDate, amountCents, rawDescription, bankCategory }) => ({
    date: transactionDate,
    amount: (amountCents / 100).toFixed(2),
    description: rawDescription,
    bankCategory,
  }))
);
if (rejected.length > 0) console.log('rejected:', rejected);
