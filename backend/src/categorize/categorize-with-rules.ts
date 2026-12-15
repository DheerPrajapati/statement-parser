import { and, eq, isNull, notExists } from 'drizzle-orm';
import { db } from '../db/index';
import { merchantAliases, merchants, predictions, transactions } from '../db/schema';
import { confidenceFor, matchAlias } from './match-alias';

export const RULES_MODEL_VERSION = 'rules-v1';

export interface CategorizeSummary {
  checked: number;
  matched: number;
  categorized: number;
}

export async function categorizeWithRules(): Promise<CategorizeSummary> {
  return await db.transaction(async (tx) => {
    const aliases = await tx.select().from(merchantAliases);

    const defaultCategoryByMerchant = new Map<number, number | null>();
    for (const merchant of await tx.select().from(merchants)) {
      defaultCategoryByMerchant.set(merchant.id, merchant.defaultCategoryId);
    }

    // Only look at transactions the rules haven't categorized yet, so running this twice is safe.
    const uncategorized = await tx
      .select()
      .from(transactions)
      .where(
        notExists(
          tx
            .select()
            .from(predictions)
            .where(and(eq(predictions.transactionId, transactions.id), eq(predictions.source, 'rule')))
        )
      );

    let matched = 0;
    let categorized = 0;

    for (const transaction of uncategorized) {
      const alias = matchAlias(transaction.cleanedDescription, aliases);
      if (!alias) {
        continue;
      }
      matched++;

      await tx
        .update(transactions)
        .set({ merchantId: alias.merchantId })
        .where(and(eq(transactions.id, transaction.id), isNull(transactions.merchantId)));

      const categoryId = defaultCategoryByMerchant.get(alias.merchantId);
      if (!categoryId) {
        continue;
      }

      await tx.insert(predictions).values({
        transactionId: transaction.id,
        categoryId,
        confidence: confidenceFor(alias),
        source: 'rule',
        modelVersion: RULES_MODEL_VERSION,
        rationale: `Matched alias "${alias.pattern}"`,
      });
      categorized++;
    }

    return { checked: uncategorized.length, matched, categorized };
  });
}
