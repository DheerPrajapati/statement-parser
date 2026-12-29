import { desc, eq, notExists } from 'drizzle-orm';
import { db } from '../db/index';
import { categories, labels, predictions, transactions } from '../db/schema';
import { buildUserPrompt, SYSTEM_PROMPT, type TransactionToCategorize } from './llm-prompt';
import { getProvider, makeResultSchema } from './llm-providers';

const BATCH_SIZE = 20;
const MAX_EXAMPLES = 50;

export interface LlmSummary {
  modelVersion: string;
  checked: number;
  categorized: number;
}

export async function categorizeWithLlm(): Promise<LlmSummary> {
  const allCategories = await db.select().from(categories);
  const categoryIdByName = new Map(allCategories.map((c) => [c.name, c.id]));
  const categoryNames = allCategories.map((c) => c.name);

  const todo = await db
    .select()
    .from(transactions)
    .where(notExists(db.select().from(predictions).where(eq(predictions.transactionId, transactions.id))));

  const provider = getProvider();
  if (todo.length === 0) {
    return { modelVersion: provider.modelVersion, checked: 0, categorized: 0 };
  }

  const examples = await loadExamples();
  let categorized = 0;

  for (let start = 0; start < todo.length; start += BATCH_SIZE) {
    const batch = todo.slice(start, start + BATCH_SIZE);

    const transactionByKey = new Map(batch.map((t, i) => [`t${i + 1}`, t]));
    const toCategorize: TransactionToCategorize[] = [...transactionByKey].map(([key, t]) => ({
      key,
      description: t.rawDescription,
      amountCents: t.amountCents,
      bankCategory: t.bankCategory,
    }));

    const output = await provider.ask(
      SYSTEM_PROMPT,
      buildUserPrompt(categoryNames, examples, toCategorize),
      makeResultSchema(categoryNames)
    );
    if (!output) {
      console.warn('The LLM returned no usable answer for a batch; skipping it.');
      continue;
    }

    const rows = [];
    for (const result of output.results) {
      const transaction = transactionByKey.get(result.key);
      const categoryId = categoryIdByName.get(result.category);
      if (!transaction || !categoryId) {
        continue;
      }
      rows.push({
        transactionId: transaction.id,
        categoryId,
        confidence: Math.min(1, Math.max(0, result.confidence)),
        source: 'llm',
        modelVersion: provider.modelVersion,
        rationale: result.reason,
      });
    }

    if (rows.length > 0) {
      await db.insert(predictions).values(rows);
      categorized += rows.length;
    }
  }

  return { modelVersion: provider.modelVersion, checked: todo.length, categorized };
}

async function loadExamples() {
  const rows = await db
    .select({
      description: transactions.cleanedDescription,
      correctedCategoryId: labels.correctedCategoryId,
      predictedCategoryId: predictions.categoryId,
    })
    .from(labels)
    .innerJoin(transactions, eq(transactions.id, labels.transactionId))
    .leftJoin(predictions, eq(predictions.id, labels.predictionId))
    .orderBy(desc(labels.createdAt))
    .limit(MAX_EXAMPLES);

  const nameById = new Map((await db.select().from(categories)).map((c) => [c.id, c.name]));

  const examples = [];
  for (const row of rows) {
    const categoryId = row.correctedCategoryId ?? row.predictedCategoryId;
    const category = categoryId ? nameById.get(categoryId) : undefined;
    if (category) {
      examples.push({ description: row.description, category });
    }
  }
  return examples;
}
