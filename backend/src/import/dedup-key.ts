export function makeDedupKeys(
  accountId: string,
  transactions: { transactionDate: string; amountCents: number; cleanedDescription: string }[]
): string[] {
  const timesSeen = new Map<string, number>();
  const keys: string[] = [];

  for (const t of transactions) {
    const baseKey = `${accountId}|${t.transactionDate}|${t.amountCents}|${t.cleanedDescription}`;
    const count = (timesSeen.get(baseKey) ?? 0) + 1;
    timesSeen.set(baseKey, count);
    keys.push(`${baseKey}|${count}`);
  }

  return keys;
}

