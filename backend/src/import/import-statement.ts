import { createHash } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/index';
import { imports, transactions } from '../db/schema';
import { parseCapitalOneCsv } from '../parsers/capital-one-csv';
import { cleanDescription } from './clean-description';
import { makeDedupKeys } from './dedup-key';

/** What happened during an import, so the caller can print a summary. */
export interface ImportSummary {
  importId: string;
  parsedRows: number; // rows the parser could read
  insertedRows: number; // new transactions saved
  duplicateRows: number; // rows skipped because an earlier import already had them
  rejectedRows: number; // rows the parser couldn't read (saved in imports.rejected_rows)
}

/**
 * Saves one statement file into the database.
 *
 * Steps:
 *   1. Hash the file. If we've imported this exact file before, stop.
 *   2. Parse the CSV into transactions.
 *   3. Clean each description and give each transaction a dedup key.
 *   4. In one database transaction: save the `imports` row, then save every
 *      transaction whose dedup key isn't in the database yet.
 *
 * Step 4 is all-or-nothing: if anything fails halfway, nothing is saved,
 * so you never end up with half an import.
 */
export async function importStatement(
  accountId: string,
  filename: string,
  fileText: string
): Promise<ImportSummary> {
  // 1. Hash the file. The same bytes always give the same hash, so it's a fingerprint for the file.
  const fileSha256 = createHash('sha256').update(fileText).digest('hex');

  const alreadyImported = await db.select().from(imports).where(eq(imports.fileSha256, fileSha256));
  if (alreadyImported.length > 0) {
    throw new Error(`This exact file was already imported (import ${alreadyImported[0].id}).`);
  }

  // 2. Parse. This throws if the file isn't a Capital One CSV.
  const parsed = parseCapitalOneCsv(fileText);

  // 3. Clean descriptions, then make dedup keys.
  const cleaned = parsed.transactions.map((t) => ({
    ...t,
    cleanedDescription: cleanDescription(t.rawDescription),
  }));
  const dedupKeys = makeDedupKeys(accountId, cleaned);

  // 4. Save everything in one database transaction. `tx` works like `db`,
  //    but everything done with it is committed together at the end, or not at all.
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

    // Find which of our dedup keys are already in the database (from earlier imports).
    const existingKeys = new Set<string>();
    if (dedupKeys.length > 0) {
      const existing = await tx
        .select({ dedupKey: transactions.dedupKey })
        .from(transactions)
        .where(inArray(transactions.dedupKey, dedupKeys));
      for (const row of existing) {
        existingKeys.add(row.dedupKey);
      }
    }

    // Build the rows to insert, skipping the ones we already have.
    const newRows = [];
    for (let i = 0; i < cleaned.length; i++) {
      const t = cleaned[i];
      const dedupKey = dedupKeys[i];
      if (existingKeys.has(dedupKey)) {
        continue; // already saved by an earlier import
      }
      newRows.push({
        accountId,
        importId: importRow.id,
        transactionDate: t.transactionDate,
        postedDate: t.postedDate,
        amountCents: t.amountCents,
        rawDescription: t.rawDescription,
        cleanedDescription: t.cleanedDescription,
        bankCategory: t.bankCategory,
        externalId: t.externalId,
        dedupKey,
        raw: t.raw,
      });
    }

    if (newRows.length > 0) {
      await tx.insert(transactions).values(newRows);
    }

    return {
      importId: importRow.id,
      parsedRows: parsed.transactions.length,
      insertedRows: newRows.length,
      duplicateRows: parsed.transactions.length - newRows.length,
      rejectedRows: parsed.rejected.length,
    };
  });
}
