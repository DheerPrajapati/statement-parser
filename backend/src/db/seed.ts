import 'dotenv/config';
import { and, eq, sql } from 'drizzle-orm';
import { db } from './index';
import { accounts, categories, merchantAliases, merchants } from './schema';

try {
  const myAccounts = [
    { institution: 'capital_one', kind: 'credit_card', displayName: 'Capital One Venture X' },
  ];
  for (const account of myAccounts) {
    const existing = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.institution, account.institution), eq(accounts.displayName, account.displayName)));
    if (existing.length === 0) {
      await db.insert(accounts).values(account);
    }
  }

  await db
    .insert(categories)
    .values([
      { name: 'Groceries' }, { name: 'Dining' }, { name: 'Transportation' }, { name: 'Travel' },
      { name: 'Entertainment' }, { name: 'Utilities' }, { name: 'Healthcare' }, { name: 'Shopping' },
      { name: 'Income' }, { name: 'Transfers' }, { name: 'Other' },
    ])
    .onConflictDoNothing();

 
  const categoryId: Record<string, number> = {};
  for (const c of await db.select().from(categories)) categoryId[c.name] = c.id;

  const myMerchants = [
    { canonicalName: 'American Airlines', category: 'Travel' },
    { canonicalName: 'Delta Airlines', category: 'Travel' },
    { canonicalName: 'United Airlines', category: 'Travel' },
    { canonicalName: 'Crazy Thai', category: 'Dining' },
    { canonicalName: 'Starbucks', category: 'Dining' },
    { canonicalName: 'Best Buy', category: 'Shopping' },
    { canonicalName: 'Costco', category: 'Groceries' },
    { canonicalName: 'Target', category: 'Shopping' },
  ];
  await db
    .insert(merchants)
    .values(myMerchants.map((m) => ({ canonicalName: m.canonicalName, defaultCategoryId: categoryId[m.category] })))
    .onConflictDoUpdate({
      target: merchants.canonicalName,
      set: { defaultCategoryId: sql`excluded.default_category_id` },
    });

  const merchantId: Record<string, number> = {};
  for (const m of await db.select().from(merchants)) merchantId[m.canonicalName] = m.id;

  const myAliases = [
    { pattern: 'american airlines', merchant: 'American Airlines' },
    { pattern: 'american air', merchant: 'American Airlines' },
    { pattern: 'delta air lines', merchant: 'Delta Airlines' },
    { pattern: 'delta air', merchant: 'Delta Airlines' },
    { pattern: 'united airlines', merchant: 'United Airlines' },
    { pattern: 'crazy thai', merchant: 'Crazy Thai' },
    { pattern: 'starbucks', merchant: 'Starbucks' },
    { pattern: 'best buy', merchant: 'Best Buy' },
    { pattern: 'costco whse', merchant: 'Costco' },
    { pattern: 'costco', merchant: 'Costco' },
    { pattern: 'target', merchant: 'Target' },
  ];
  await db
    .insert(merchantAliases)
    .values(myAliases.map((a) => ({ pattern: a.pattern, merchantId: merchantId[a.merchant], source: 'seed' })))
    .onConflictDoNothing();

  console.log('accounts:', await db.select().from(accounts));
  console.log('categories:', await db.select().from(categories));
  console.log('merchants:', await db.select().from(merchants));
  console.log('aliases:', (await db.select().from(merchantAliases)).length);
} finally {
  await db.$client.end();
}
