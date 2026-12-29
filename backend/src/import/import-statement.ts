import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { suggestColumns } from '../categorize/suggest-columns';
import { db } from '../db/index';
import { accounts, imports, transactions } from '../db/schema';
import { CAPITAL_ONE_CARD_CSV } from '../parsers/capital-one-csv';
import { decodeFile } from '../parsers/decode-file';
import { parseStatement } from '../parsers/parse-statement';
import type { AccountKind, ColumnMapping } from '../parsers/types';
import { cleanDescription } from './clean-description';
import { makeDedupKeys } from './dedup-key';
import { selectNew } from './select-new';

const SAMPLE_SIZE = 5;

export interface ImportOptions {
  // The user has seen the warnings and wants the rows saved.
  confirmed?: boolean;
  // The user saw money in and money out the wrong way round.
  flipAmounts?: boolean;
  columns?: ColumnMapping;
}

export interface ImportSummary {
  status: 'imported';
  importId: string;
  format: string;
  parsedRows: number;
  insertedRows: number;
  duplicateRows: number;
  rejectedRows: number;
}

export interface ImportNeedsConfirmation {
  status: 'needs_confirmation';
  format: string;
  warnings: string[];
  parsedRows: number;
  rejectedRows: number;
  sample: { transactionDate: string; amountCents: number; rawDescription: string }[];
  columns?: ColumnMapping;
}

export async function importStatement(
  accountId: string,
  filename: string,
  fileBytes: Uint8Array,
  options: ImportOptions = {}
): Promise<ImportSummary | ImportNeedsConfirmation> {
  const [account] = await db.select().from(accounts).where(eq(accounts.id, accountId));
  if (!account) {
    throw new Error('Account not found');
  }

  const fileText = decodeFile(fileBytes);
  const fileSha256 = createHash('sha256').update(fileText).digest('hex');

  const alreadyImported = await db.select().from(imports).where(eq(imports.fileSha256, fileSha256));
  if (alreadyImported.length > 0) {
    throw new Error(`This exact file was already imported (import ${alreadyImported[0].id}).`);
  }

  const parsed = await parseStatement(fileText, {
    accountKind: account.kind as AccountKind,
    columns: options.columns,
    suggestColumns,
  });

  const warnings = [...parsed.warnings];
  if (parsed.format === CAPITAL_ONE_CARD_CSV && account.institution !== 'capital_one') {
    warnings.push(`This is a Capital One card file, but "${account.displayName}" is not a Capital One account.`);
  }
  if (parsed.accountLast4 && account.last4 && parsed.accountLast4 !== account.last4) {
    warnings.push(
      `This file is for an account ending in ${parsed.accountLast4}, but "${account.displayName}" ends in ${account.last4}.`
    );
  }
  if (parsed.accountKind && (parsed.accountKind === 'credit_card') !== (account.kind === 'credit_card')) {
    const kindText = parsed.accountKind === 'credit_card' ? 'a credit card' : 'a bank account';
    warnings.push(`This file is from ${kindText}, which doesn't match "${account.displayName}".`);
  }

  if (warnings.length > 0 && !options.confirmed) {
    return {
      status: 'needs_confirmation',
      format: parsed.format,
      warnings,
      parsedRows: parsed.transactions.length,
      rejectedRows: parsed.rejected.length,
      sample: parsed.transactions.slice(0, SAMPLE_SIZE).map((t) => ({
        transactionDate: t.transactionDate,
        amountCents: t.amountCents,
        rawDescription: t.rawDescription,
      })),
      columns: parsed.columns,
    };
  }

  const cleaned = parsed.transactions.map((t) => ({
    ...t,
    amountCents: options.flipAmounts && t.amountCents !== 0 ? -t.amountCents : t.amountCents,
    cleanedDescription: cleanDescription(t.rawDescription),
  }));
  const dedupKeys = makeDedupKeys(accountId, cleaned);
  const candidates = cleaned.map((t, i) => ({ ...t, dedupKey: dedupKeys[i] }));

  return await db.transaction(async (tx) => {
    const [importRow] = await tx
      .insert(imports)
      .values({
        fileSha256,
        filename,
        format: parsed.format,
        rowCount: parsed.transactions.length,
        rejectedRows: parsed.rejected,
      })
      .returning();

    if (parsed.accountLast4 && !account.last4) {
      await tx.update(accounts).set({ last4: parsed.accountLast4 }).where(eq(accounts.id, accountId));
    }

    const existing = await tx
      .select({ dedupKey: transactions.dedupKey, externalId: transactions.externalId })
      .from(transactions)
      .where(eq(transactions.accountId, accountId));

    const newRows = selectNew(candidates, existing).map((t) => ({
      accountId,
      importId: importRow.id,
      transactionDate: t.transactionDate,
      postedDate: t.postedDate,
      amountCents: t.amountCents,
      rawDescription: t.rawDescription,
      cleanedDescription: t.cleanedDescription,
      bankCategory: t.bankCategory,
      externalId: t.externalId,
      dedupKey: t.dedupKey,
      raw: t.raw,
    }));

    // Postgres allows 65,535 parameters per query, which a few years of history can exceed.
    for (let start = 0; start < newRows.length; start += 1000) {
      await tx.insert(transactions).values(newRows.slice(start, start + 1000));
    }

    return {
      status: 'imported' as const,
      importId: importRow.id,
      format: parsed.format,
      parsedRows: parsed.transactions.length,
      insertedRows: newRows.length,
      duplicateRows: parsed.transactions.length - newRows.length,
      rejectedRows: parsed.rejected.length,
    };
  });
}
