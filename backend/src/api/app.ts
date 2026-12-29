import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { categorizeWithLlm } from '../categorize/categorize-with-llm';
import { categorizeWithRules } from '../categorize/categorize-with-rules';
import { db } from '../db/index';
import { accounts, categories } from '../db/schema';
import { importStatement } from '../import/import-statement';
import { applyLabel, LabelError, type LabelInput } from '../review/apply-label';
import { listTransactions } from '../review/list-transactions';

const newAccountSchema = z.object({
  institution: z.string().trim().min(1),
  displayName: z.string().trim().min(1),
  kind: z.enum(['credit_card', 'checking', 'savings']),
});

const column = z.number().int().min(0);
const columnsSchema = z.object({
  headerRow: column.nullable(),
  transactionDate: column,
  description: column,
  postedDate: column.optional(),
  amount: column.optional(),
  debit: column.optional(),
  credit: column.optional(),
  type: column.optional(),
});

export const app = new Hono().basePath('/api');

app.get('/categories', async (c) => {
  return c.json(await db.select().from(categories).orderBy(categories.name));
});

app.get('/accounts', async (c) => {
  return c.json(await db.select().from(accounts).orderBy(accounts.displayName));
});

app.post('/accounts', async (c) => {
  const parsed = newAccountSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'An account needs a bank, a name and a kind (credit_card, checking or savings)' }, 400);
  }

  const { institution, displayName, kind } = parsed.data;
  const [sameName] = await db.select().from(accounts).where(eq(accounts.displayName, displayName));
  if (sameName) {
    return c.json({ error: `There is already an account named "${displayName}"` }, 400);
  }

  const [account] = await db
    .insert(accounts)
    .values({ institution: institution.toLowerCase().replace(/[^a-z0-9]+/g, '_'), displayName, kind })
    .returning();
  return c.json(account, 201);
});

app.get('/transactions', async (c) => {
  const onlyNeedsReview = c.req.query('status') !== 'all';
  return c.json(await listTransactions(onlyNeedsReview));
});

app.post('/imports', async (c) => {
  const body = await c.req.parseBody();
  const file = body['file'];
  if (!(file instanceof File)) {
    return c.json({ error: 'Send the statement as a form field named "file"' }, 400);
  }

  const accountId = body['accountId'];
  if (typeof accountId !== 'string' || !accountId) {
    return c.json({ error: 'Pick the account this statement belongs to' }, 400);
  }

  try {
    const summary = await importStatement(accountId, file.name, new Uint8Array(await file.arrayBuffer()), {
      confirmed: body['confirmed'] === 'true',
      flipAmounts: body['flipAmounts'] === 'true',
      columns: typeof body['columns'] === 'string' ? columnsSchema.parse(JSON.parse(body['columns'])) : undefined,
    });
    if (summary.status === 'needs_confirmation') {
      return c.json(summary);
    }

    const categorized = await categorizeWithRules();

    let llmCategorized = 0;
    let llmError: string | null = null;
    try {
      llmCategorized = (await categorizeWithLlm()).categorized;
    } catch (error) {
      llmError = (error as Error).message;
    }

    return c.json({ ...summary, categorized: categorized.categorized, llmCategorized, llmError }, 201);
  } catch (error) {
    return c.json({ error: (error as Error).message }, 400);
  }
});

app.post('/transactions/:id/labels', async (c) => {
  const body = await c.req.json<LabelInput>();
  if (body.verdict !== 'good' && body.verdict !== 'bad') {
    return c.json({ error: 'verdict must be "good" or "bad"' }, 400);
  }

  try {
    await applyLabel(c.req.param('id'), {
      verdict: body.verdict,
      correctedCategoryId: body.correctedCategoryId,
      merchantName: body.merchantName,
    });
    return c.json({ ok: true }, 201);
  } catch (error) {
    if (error instanceof LabelError) {
      return c.json({ error: error.message }, error.status);
    }
    throw error;
  }
});

app.onError((error, c) => {
  console.error(error);
  const cause = (error as Error).cause as { message?: string } | undefined;
  return c.json({ error: cause?.message ?? error.message }, 500);
});
