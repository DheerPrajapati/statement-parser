import { describe, expect, it } from 'vitest';
import { toMapping } from './suggest-columns';

const rows = [['Datum', 'Text', 'Betrag'], ['20.11.2026', 'REWE', '-5,00']];
const answer = {
  headerRow: 0, transactionDate: 0, postedDate: null, description: 1,
  amount: 2, debit: null, credit: null, type: null,
};

describe('toMapping', () => {
  it('accepts a usable answer', () => {
    expect(toMapping(answer, rows)).toMatchObject({ headerRow: 0, transactionDate: 0, description: 1, amount: 2 });
  });

  it('refuses columns that are missing, repeated or out of range', () => {
    expect(toMapping({ ...answer, amount: null }, rows)).toBeNull();
    expect(toMapping({ ...answer, amount: 1 }, rows)).toBeNull();
    expect(toMapping({ ...answer, amount: 9 }, rows)).toBeNull();
    expect(toMapping({ ...answer, headerRow: 5 }, rows)).toBeNull();
  });

  it('drops an optional column that repeats a required one', () => {
    expect(toMapping({ ...answer, postedDate: 0 }, rows)?.postedDate).toBeUndefined();
  });
});
