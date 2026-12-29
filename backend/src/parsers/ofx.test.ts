import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isOfx, parseOfx } from './ofx';

const sgml = readFileSync(new URL('./__fixtures__/checking-sgml.ofx', import.meta.url), 'utf-8');
const xml = readFileSync(new URL('./__fixtures__/credit-card-xml.ofx', import.meta.url), 'utf-8');

describe('parseOfx', () => {
  it('reads OFX 1.x, where tags are not closed', () => {
    const result = parseOfx(sgml);
    expect(result).toMatchObject({ format: 'ofx', accountKind: 'checking', accountLast4: '6789', rejected: [], warnings: [] });
    expect(result.transactions.map((t) => [t.transactionDate, t.rawDescription, t.amountCents, t.externalId])).toEqual([
      ['2026-11-20', 'AT&T WIRELESS', -8512, '202611200001'],
      ['2026-11-15', 'ACME CORP PAYROLL', 210000, '202611150001'],
      ['2026-11-10', 'A VERY LONG MERCHANT NAME THAT DOES NOT FIT', -1000, '202611100001'],
    ]);
  });

  it('reads OFX 2.x (XML) credit card files, using the purchase date when given', () => {
    const result = parseOfx(xml);
    expect(result).toMatchObject({ accountKind: 'credit_card', accountLast4: '4321' });
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions[0]).toMatchObject({ transactionDate: '2026-11-18', postedDate: '2026-11-20', amountCents: -1234 });
  });

  it('rejects a bad transaction and keeps the rest', () => {
    const result = parseOfx(sgml.replace('<TRNAMT>-85.12', '<TRNAMT>oops'));
    expect(result.transactions).toHaveLength(2);
    expect(result.rejected).toMatchObject([{ reason: 'Bad TRNAMT: "oops"' }]);
  });

  it('switches signs, with a warning, when a bank exports debits as positive', () => {
    const result = parseOfx(sgml.replaceAll('<TRNAMT>-', '<TRNAMT>'));
    expect(result.transactions.map((t) => t.amountCents)).toEqual([-8512, 210000, -1000]);
    expect(result.warnings).toHaveLength(1);
  });

  it('refuses a file with two accounts', () => {
    expect(() => parseOfx(sgml + sgml.replace('123456789', '555500001111'))).toThrow(/covers 2 accounts/);
  });

  it('tells OFX from CSV', () => {
    expect(isOfx(sgml)).toBe(true);
    expect(isOfx(xml)).toBe(true);
    expect(isOfx('Date,Description,Amount')).toBe(false);
  });
});
