import { createHash } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/index';
import { imports, transactions } from '../db/schema';
import { parseCapitalOneCsv } from '../parsers/capital-one-csv';
import { cleanDescription } from './clean-description';
import { makeDedupKeys } from './dedup-key';

export interface ImportSummary {
  importId: string;
  parsedRows: number;
  insertedRows: number;
  duplicateRows: number;
  rejectedRows: number;
}

export async function importStatement(
  accountId: string,
  filename: string,
  fileText: string
): Promise<ImportSummary> {
  const fileSha256 = createHash('sha256').update(fileText).digest('hex');

  const alreadyImported = await db.select().from(imports).where(eq(imports.fileSha256, fileSha256));
  if (alreadyImported.length > 0) {
    throw new Error(`This exact file was already imported (import ${alreadyImported[0].id}).`);
  }

  const parsed = parseCapitalOneCsv(fileText);

  const cleaned = parsed.transactions.map((t) => ({
    ...t,
    cleanedDescription: cleanDescription(t.rawDescription),
  }));
  const dedupKeys = makeDedupKeys(accountId, cleaned);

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

    const newRows = [];
    for (let i = 0; i < cleaned.length; i++) {
      const t = cleaned[i];
      const dedupKey = dedupKeys[i];
      if (existingKeys.has(dedupKey)) {
        continue;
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
