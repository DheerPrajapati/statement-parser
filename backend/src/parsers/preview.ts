import { readFileSync } from 'node:fs';
import path from 'node:path';
import { decodeFile } from './decode-file';
import { parseStatement } from './parse-statement';
import type { AccountKind } from './types';

const file = process.argv[2];
if (!file) {
  console.error('Usage: pnpm parse:preview <path to CSV, OFX or QFX> [credit_card|checking|savings]');
  process.exit(1);
}

const accountKind = (process.argv[3] ?? 'credit_card') as AccountKind;
const text = decodeFile(readFileSync(path.resolve(file)));
const { format, transactions, rejected, warnings } = await parseStatement(text, { accountKind });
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

for (const warning of warnings) console.log('warning:', warning);
