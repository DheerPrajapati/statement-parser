import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAPITAL_ONE_CARD_CSV, isCapitalOneCardCsv, parseCapitalOneCsv } from './capital-one-csv';

const HEADER = 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit';
const fixture = readFileSync(new URL('./__fixtures__/capital-one-card.csv', import.meta.url), 'utf-8');

describe('parseCapitalOneCsv', () => {
  const result = parseCapitalOneCsv(fixture);

  it('parses every row of the fixture and rejects none', () => {
    expect(result.format).toBe(CAPITAL_ONE_CARD_CSV);
    expect(result.transactions).toHaveLength(5);
    expect(result.rejected).toEqual([]);
  });

  it('turns a debit into a negative amount in cents', () => {
    expect(result.transactions[0]).toEqual({
      transactionDate: '2026-11-20',
      postedDate: '2026-11-21',
      amountCents: -1530,
      rawDescription: "TRADER JOE'S #552",
      cardLast4: '1234',
      bankCategory: 'Merchandise',
      externalId: null,
      raw: {
        'Transaction Date': '2026-11-20',
        'Posted Date': '2026-11-21',
        'Card No.': '1234',
        Description: "TRADER JOE'S #552",
        Category: 'Merchandise',
        Debit: '15.30',
        Credit: '',
      },
    });
  });

  it('turns a credit (payment or refund) into a positive amount', () => {
    expect(result.transactions[2].amountCents).toBe(25000);
    expect(result.transactions[4].amountCents).toBe(10); // 0.10 -> 10 cents, no float error
  });

  it('handles quoted descriptions with commas and amounts with thousands separators', () => {
    expect(result.transactions[1].rawDescription).toBe('STARBUCKS STORE 0042, SEATTLE');
    expect(result.transactions[3].amountCents).toBe(-129999);
  });

  it('handles a byte-order mark and Windows line endings', () => {
    const text = '﻿' + [HEADER, '2026-11-20,2026-11-21,1234,TARGET,Merchandise,5,'].join('\r\n');
    const { transactions } = parseCapitalOneCsv(text);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].amountCents).toBe(-500);
  });

  it('allows a missing posted date (pending transactions)', () => {
    const text = [HEADER, '2026-11-20,,1234,TARGET,Merchandise,5.00,'].join('\n');
    expect(parseCapitalOneCsv(text).transactions[0].postedDate).toBeNull();
  });

  it('rejects bad rows with a line number and reason, and keeps the good ones', () => {
    const text = [
      HEADER,
      '2026-11-20,2026-11-21,1234,GOOD ROW,Dining,1.00,', // line 2
      '2026-02-30,2026-03-01,1234,IMPOSSIBLE DATE,Dining,1.00,', // line 3
      '2026-11-20,2026-11-21,1234,NO AMOUNT,Dining,,', // line 4
      '2026-11-20,2026-11-21,1234,BOTH AMOUNTS,Dining,1.00,1.00', // line 5
      '2026-11-20,2026-11-21,1234,BAD AMOUNT,Dining,abc,', // line 6
      '2026-11-20,2026-11-21,1234,,Dining,1.00,', // line 7
    ].join('\n');

    const { transactions, rejected } = parseCapitalOneCsv(text);
    expect(transactions.map((t) => t.rawDescription)).toEqual(['GOOD ROW']);
    expect(rejected.map((r) => [r.line, r.reason])).toEqual([
      [3, 'Bad Transaction Date: "2026-02-30"'],
      [4, 'Row has neither Debit nor Credit'],
      [5, 'Row has both Debit and Credit'],
      [6, 'Bad Debit amount: "abc"'],
      [7, 'Missing Description'],
    ]);
  });

  it('throws on a file that is not a Capital One CSV', () => {
    expect(() => parseCapitalOneCsv('Date,Amount,Memo\n2026-11-20,5.00,X')).toThrow(/Not a Capital One/);
  });
});

describe('isCapitalOneCardCsv', () => {
  it('recognizes the Capital One header, with or without a byte-order mark', () => {
    expect(isCapitalOneCardCsv(fixture)).toBe(true);
    expect(isCapitalOneCardCsv('﻿' + HEADER)).toBe(true);
  });

  it('rejects other layouts', () => {
    expect(isCapitalOneCardCsv('Date,Description,Amount')).toBe(false);
    expect(isCapitalOneCardCsv('')).toBe(false);
  });
});
