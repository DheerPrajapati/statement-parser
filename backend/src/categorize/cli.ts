// Run from backend/: pnpm categorize
import 'dotenv/config';
import { db } from '../db/index';
import { categorizeWithRules } from './categorize-with-rules';

try {
  const summary = await categorizeWithRules();
  console.log(`Checked ${summary.checked} uncategorized transactions:`);
  console.log(`  ${summary.categorized} categorized by a merchant alias`);
  console.log(`  ${summary.checked - summary.matched} had no matching alias`);
  console.log(`  ${summary.matched - summary.categorized} matched a merchant with no default category`);
} catch (error) {
  console.error('Categorize failed:', (error as Error).message);
  const cause = (error as Error).cause as { message?: string } | undefined;
  if (cause) {
    console.error('Cause:', cause.message ?? cause);
  }
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
