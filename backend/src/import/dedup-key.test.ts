import { describe, expect, it } from 'vitest';
import { makeDedupKeys } from './dedup-key';

const coffee = { transactionDate: '2026-11-20', amountCents: -350, cleanedDescription: 'starbucks' };
const lunch = { transactionDate: '2026-11-20', amountCents: -1200, cleanedDescription: 'crazy thai' };

describe('makeDedupKeys', () => {
  it('builds the key from account, date, amount and description', () => {
    expect(makeDedupKeys('acct1', [lunch])).toEqual(['acct1|2026-11-20|-1200|crazy thai|1']);
  });

  it('numbers identical transactions so two real coffees are not treated as duplicates', () => {
    const keys = makeDedupKeys('acct1', [coffee, lunch, coffee]);
    expect(keys[0]).toBe('acct1|2026-11-20|-350|starbucks|1');
    expect(keys[2]).toBe('acct1|2026-11-20|-350|starbucks|2');
  });

  it('gives the same keys when an overlapping file has the same transactions', () => {
    const firstFile = makeDedupKeys('acct1', [coffee, coffee, lunch]);
    const secondFile = makeDedupKeys('acct1', [lunch, coffee, coffee]);
    expect(new Set(secondFile)).toEqual(new Set(firstFile));
  });

  it('gives different keys for different accounts', () => {
    expect(makeDedupKeys('acct1', [coffee])).not.toEqual(makeDedupKeys('acct2', [coffee]));
  });
});
