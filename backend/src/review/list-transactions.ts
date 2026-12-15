import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index';
import { categories, labels, merchants, predictions, transactions } from '../db/schema';

export interface ReviewRow {
  id: string;
  transactionDate: string;
  amountCents: number;
  rawDescription: string;
  cleanedDescription: string;
  bankCategory: string | null;
  merchantName: string | null;
  prediction: { id: string; categoryId: number; categoryName: string; confidence: number; source: string } | null;
  label: { verdict: string; correctedCategoryId: number | null } | null;
}

export async function listTransactions(onlyNeedsReview: boolean): Promise<ReviewRow[]> {
  const rows = await db
    .select({ transaction: transactions, merchantName: merchants.canonicalName })
    .from(transactions)
    .leftJoin(merchants, eq(merchants.id, transactions.merchantId))
    .orderBy(desc(transactions.transactionDate));

  const allPredictions = await db
    .select({ prediction: predictions, categoryName: categories.name })
    .from(predictions)
    .innerJoin(categories, eq(categories.id, predictions.categoryId))
    .orderBy(desc(predictions.createdAt));

  const allLabels = await db.select().from(labels).orderBy(desc(labels.createdAt));

  // Results are sorted newest first, so the first one we see per transaction is the latest.
  const latestPrediction = new Map<string, (typeof allPredictions)[number]>();
  for (const p of allPredictions) {
    if (!latestPrediction.has(p.prediction.transactionId)) {
      latestPrediction.set(p.prediction.transactionId, p);
    }
  }
  const latestLabel = new Map<string, (typeof allLabels)[number]>();
  for (const l of allLabels) {
    if (!latestLabel.has(l.transactionId)) {
      latestLabel.set(l.transactionId, l);
    }
  }

  const result: ReviewRow[] = [];
  for (const { transaction, merchantName } of rows) {
    const p = latestPrediction.get(transaction.id);
    const l = latestLabel.get(transaction.id);
    if (onlyNeedsReview && l) {
      continue;
    }
    result.push({
      id: transaction.id,
      transactionDate: transaction.transactionDate,
      amountCents: transaction.amountCents,
      rawDescription: transaction.rawDescription,
      cleanedDescription: transaction.cleanedDescription,
      bankCategory: transaction.bankCategory,
      merchantName,
      prediction: p
        ? {
            id: p.prediction.id,
            categoryId: p.prediction.categoryId,
            categoryName: p.categoryName,
            confidence: p.prediction.confidence,
            source: p.prediction.source,
          }
        : null,
      label: l ? { verdict: l.verdict, correctedCategoryId: l.correctedCategoryId } : null,
    });
  }
  return result;
}
