import { desc, eq } from 'drizzle-orm';
import { categorizeWithRules } from '../categorize/categorize-with-rules';
import { db } from '../db/index';
import { labels, merchantAliases, merchants, predictions, transactions } from '../db/schema';

export interface LabelInput {
  verdict: 'good' | 'bad';
  correctedCategoryId?: number;
  merchantName?: string;
}

export async function applyLabel(transactionId: string, input: LabelInput): Promise<void> {
  await db.transaction(async (tx) => {
    const [transaction] = await tx.select().from(transactions).where(eq(transactions.id, transactionId));
    if (!transaction) {
      throw new LabelError(404, 'Transaction not found');
    }

    const [prediction] = await tx
      .select()
      .from(predictions)
      .where(eq(predictions.transactionId, transactionId))
      .orderBy(desc(predictions.createdAt))
      .limit(1);

    if (input.verdict === 'good') {
      if (!prediction) {
        throw new LabelError(400, 'There is no prediction to mark as good; pick a category instead');
      }
      await tx.insert(labels).values({ transactionId, predictionId: prediction.id, verdict: 'good' });
      return;
    }

    if (!input.correctedCategoryId) {
      throw new LabelError(400, 'A "bad" label needs correctedCategoryId');
    }

    let merchantName = input.merchantName?.trim();
    if (!merchantName && transaction.merchantId) {
      const [current] = await tx.select().from(merchants).where(eq(merchants.id, transaction.merchantId));
      merchantName = current?.canonicalName;
    }
    if (!merchantName) {
      merchantName = toTitleCase(transaction.cleanedDescription);
    }

    // Saving the merchant and alias is what makes future imports of this description use your category.
    const [merchant] = await tx
      .insert(merchants)
      .values({ canonicalName: merchantName, defaultCategoryId: input.correctedCategoryId })
      .onConflictDoUpdate({ target: merchants.canonicalName, set: { defaultCategoryId: input.correctedCategoryId } })
      .returning();

    if (transaction.cleanedDescription) {
      await tx
        .insert(merchantAliases)
        .values({ pattern: transaction.cleanedDescription, merchantId: merchant.id, source: 'user_correction' })
        .onConflictDoUpdate({
          target: merchantAliases.pattern,
          set: { merchantId: merchant.id, source: 'user_correction' },
        });
    }

    await tx.update(transactions).set({ merchantId: merchant.id }).where(eq(transactions.id, transactionId));

    await tx.insert(labels).values({
      transactionId,
      predictionId: prediction?.id ?? null,
      verdict: 'bad',
      correctedCategoryId: input.correctedCategoryId,
      correctedMerchantId: merchant.id,
    });
  });

  // Applies the new alias to other transactions that haven't been categorized yet.
  await categorizeWithRules();
}

export class LabelError extends Error {
  constructor(
    public status: 400 | 404,
    message: string
  ) {
    super(message);
  }
}

function toTitleCase(text: string): string {
  return text
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
