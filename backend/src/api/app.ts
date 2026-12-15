import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { categorizeWithLlm } from '../categorize/categorize-with-llm';
import { categorizeWithRules } from '../categorize/categorize-with-rules';
import { db } from '../db/index';
import { accounts, categories } from '../db/schema';
import { importStatement } from '../import/import-statement';
import { applyLabel, LabelError, type LabelInput } from '../review/apply-label';
import { listTransactions } from '../review/list-transactions';

export const app = new Hono().basePath('/api');

app.get('/categories', async (c) => {
  return c.json(await db.select().from(categories).orderBy(categories.name));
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

  const capitalOneAccounts = await db.select().from(accounts).where(eq(accounts.institution, 'capital_one'));
  if (capitalOneAccounts.length !== 1) {
    return c.json({ error: `Expected exactly one Capital One account, found ${capitalOneAccounts.length}` }, 400);
  }

  try {
    const summary = await importStatement(capitalOneAccounts[0].id, file.name, await file.text());
    const categorized = await categorizeWithRules();

    // An LLM failure (no API key, network) shouldn't undo a successful import.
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
