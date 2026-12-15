/**
 * Gives every transaction a "dedup key": a string that's the same when two imports
 * contain the same real-world transaction.
 *
 * Why we need it: if you download November 1-30 and later November 15 - December 15,
 * the second file repeats the transactions from November 15-30. Same key = already saved.
 *
 * The key is: account | date | amount | cleaned description | count
 *   e.g. "a1b2...|2026-11-20|-350|starbucks store seattle|1"
 *
 * The count at the end handles real repeats. If you bought two $3.50 coffees at the same
 * Starbucks on the same day, the first gets "|1" and the second gets "|2", so they don't
 * look like duplicates of each other. If a later file has the same two coffees, they
 * get "|1" and "|2" again, and both are correctly skipped.
 */
export function makeDedupKeys(
  accountId: string,
  transactions: { transactionDate: string; amountCents: number; cleanedDescription: string }[]
): string[] {
  const timesSeen = new Map<string, number>(); // base key -> how many times we've seen it so far
  const keys: string[] = [];

  for (const t of transactions) {
    const baseKey = `${accountId}|${t.transactionDate}|${t.amountCents}|${t.cleanedDescription}`;
    const count = (timesSeen.get(baseKey) ?? 0) + 1;
    timesSeen.set(baseKey, count);
    keys.push(`${baseKey}|${count}`);
  }

  return keys;
}

