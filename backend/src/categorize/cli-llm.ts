// Run from backend/: pnpm categorize:llm
import 'dotenv/config';
import { db } from '../db/index';
import { categorizeWithLlm } from './categorize-with-llm';

try {
  const summary = await categorizeWithLlm();
  console.log(`${summary.modelVersion} categorized ${summary.categorized} of ${summary.checked} transactions the rules missed.`);
} catch (error) {
  console.error('LLM categorize failed:', (error as Error).message);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
