import { describe, expect, it, vi } from 'vitest';
import { parseStatement } from './parse-statement';
import type { AccountKind, ColumnMapping } from './types';

async function read(lines: string[], accountKind: AccountKind = 'credit_card') {
  const result = await parseStatement(lines.join('\n'), { accountKind });
  return {
    ...result,
    rows: result.transactions.map((t) => [t.transactionDate, t.rawDescription, t.amountCents]),
  };
}

// Layouts follow each bank's export; the transactions are made up.
describe('parseStatement: bank CSV layouts', () => {
  it('Chase card: purchases are negative', async () => {
    const { rows, warnings, transactions } = await read([
      'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
      '11/20/2026,11/21/2026,TRADER JOES,Groceries,Sale,-15.30,',
      '11/18/2026,11/19/2026,Payment Thank You-Mobile,,Payment,250.00,',
    ]);
    expect(rows).toEqual([
      ['2026-11-20', 'TRADER JOES', -1530],
      ['2026-11-18', 'Payment Thank You-Mobile', 25000],
    ]);
    expect(transactions[0]).toMatchObject({ postedDate: '2026-11-21', bankCategory: 'Groceries' });
    expect(warnings).toEqual([]);
  });

  it('Chase checking: ignores the balance and the extra trailing comma', async () => {
    const { rows, warnings } = await read(
      [
        'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #',
        'DEBIT,11/20/2026,RENT,-1500.00,ACH_DEBIT,2000.00,,',
        'CREDIT,11/15/2026,PAYROLL,3000.00,ACH_CREDIT,3500.00,,',
      ],
      'checking'
    );
    expect(rows).toEqual([['2026-11-20', 'RENT', -150000], ['2026-11-15', 'PAYROLL', 300000]]);
    expect(warnings).toEqual([]);
  });

  it('Amex: purchases are positive, so signs are flipped', async () => {
    const { rows, warnings } = await read([
      'Date,Description,Amount',
      '11/20/2026,STARBUCKS,5.00',
      '11/19/2026,AUTOPAY PAYMENT - THANK YOU,-100.00',
    ]);
    expect(rows.map((r) => r[2])).toEqual([-500, 10000]);
    expect(warnings).toEqual([]);
  });

  it('Discover: "Trans. Date" header, purchases positive', async () => {
    const { rows } = await read([
      'Trans. Date,Post Date,Description,Amount,Category',
      '11/20/2026,11/20/2026,SHELL,40.00,Gasoline',
      '11/21/2026,11/21/2026,TARGET,20.00,Merchandise',
      '11/22/2026,11/22/2026,INTERNET PAYMENT - THANK YOU,-60.00,Payments and Credits',
    ]);
    expect(rows.map((r) => r[2])).toEqual([-4000, -2000, 6000]);
  });

  it('Apple Card: "Amount (USD)" and a Type column', async () => {
    const { rows } = await read([
      'Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By',
      '11/20/2026,11/21/2026,"UBER, SF",Uber,Transportation,Purchase,12.00,A',
      '11/21/2026,11/21/2026,ACH DEPOSIT,Ach,Payment,Payment,-12.00,A',
    ]);
    expect(rows.map((r) => r[2])).toEqual([-1200, 1200]);
  });

  it('Citi: separate columns with credits written as negatives, pending rows skipped', async () => {
    const { rows, rejected } = await read([
      'Status,Date,Description,Debit,Credit',
      'Cleared,11/20/2026,COSTCO,99.10,',
      'Cleared,11/21/2026,PAYMENT,,-50.00',
      'Pending,11/22/2026,GAS,30.00,',
    ]);
    expect(rows.map((r) => r[2])).toEqual([-9910, 5000]);
    expect(rejected).toMatchObject([{ line: 4, reason: 'Pending transaction' }]);
  });

  it('Capital One 360: unsigned amounts with a Debit/Credit column', async () => {
    const { rows } = await read(
      [
        'Account Number,Transaction Description,Transaction Date,Transaction Type,Transaction Amount,Balance',
        '1234,Zelle to Sam,11/20/26,Debit,25.00,100.00',
        '1234,Payroll,11/19/26,Credit,125.00,125.00',
      ],
      'checking'
    );
    expect(rows.map((r) => r[2])).toEqual([-2500, 12500]);
  });

  it('Bank of America checking: skips the summary above the header', async () => {
    const { rows, rejected } = await read(
      [
        'Description,,Summary Amt.',
        'Beginning balance as of 11/01/2026,,"1,000.00"',
        'Total credits,,"500.00"',
        '',
        'Date,Description,Amount,Running Bal.',
        '11/01/2026,Beginning balance as of 11/01/2026,,"1,000.00"',
        '11/20/2026,"VENMO, INC","-20.00","980.00"',
        '11/21/2026,PAYROLL,"500.00","1,480.00"',
      ],
      'checking'
    );
    expect(rows).toEqual([['2026-11-20', 'VENMO, INC', -2000], ['2026-11-21', 'PAYROLL', 50000]]);
    expect(rejected).toHaveLength(1);
  });

  it('Wells Fargo: no header row', async () => {
    const { rows } = await read(
      [
        '"11/20/2026","-15.30","*","","TRADER JOES"',
        '"11/19/2026","900.00","*","","PAYROLL ACME"',
      ],
      'checking'
    );
    expect(rows).toEqual([['2026-11-20', 'TRADER JOES', -1530], ['2026-11-19', 'PAYROLL ACME', 90000]]);
  });

  it('European export: semicolons, day-first dates, decimal commas', async () => {
    const { rows, warnings } = await read(
      ['Date;Description;Amount;Currency', '20.11.2026;REWE;-1.234,56;EUR', '03.11.2026;Gehalt;2.000,00;EUR'],
      'checking'
    );
    expect(rows).toEqual([['2026-11-20', 'REWE', -123456], ['2026-11-03', 'Gehalt', 200000]]);
    expect(warnings).toEqual([]);
  });

  it('still uses the strict parser for Capital One cards', async () => {
    const { format, rows } = await read([
      'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit',
      '2026-11-20,2026-11-21,1234,TARGET,Merchandise,5,',
    ]);
    expect(format).toBe('capital_one_card_csv');
    expect(rows).toEqual([['2026-11-20', 'TARGET', -500]]);
  });
});

describe('parseStatement: guesses are reported', () => {
  it('warns when day and month could be swapped', async () => {
    const { warnings } = await read(['Date,Description,Amount', '03/04/2026,A,-5.00', '05/06/2026,B,9.00'], 'checking');
    expect(warnings).toEqual([expect.stringContaining('03/04/2026 were read as month/day')]);
  });

  it('warns when a card file does not show which amounts are purchases', async () => {
    const { warnings } = await read(['Date,Description,Amount', '2026-11-20,A,5.00', '2026-11-21,B,-5.00']);
    expect(warnings).toEqual([expect.stringContaining('purchases')]);
  });

  it('warns when every bank amount is positive', async () => {
    const { warnings } = await read(['Date,Description,Amount', '2026-11-20,A,5.00'], 'checking');
    expect(warnings).toEqual([expect.stringContaining('Every amount is positive')]);
  });
});

describe('parseStatement: unknown columns', () => {
  const lines = ['Buchungstag;Empfänger;Betrag', '20.11.2026;REWE;-5,00', '21.11.2026;Gehalt;10,00'].join('\n');
  const columns: ColumnMapping = { headerRow: 0, transactionDate: 0, description: 1, amount: 2 };

  it('asks for the columns, checks them against the data, and warns', async () => {
    const suggestColumns = vi.fn().mockResolvedValue(columns);
    const result = await parseStatement(lines, { accountKind: 'checking', suggestColumns });
    expect(result.transactions.map((t) => t.amountCents)).toEqual([-500, 1000]);
    expect(result.warnings[0]).toMatch(/LLM picked the columns/);
    expect(result.columns).toEqual(columns);
  });

  it('refuses a suggestion that does not fit the data', async () => {
    const suggestColumns = vi.fn().mockResolvedValue({ ...columns, transactionDate: 1, description: 0 });
    await expect(parseStatement(lines, { accountKind: 'checking', suggestColumns })).rejects.toThrow(/Could not read 2 of 2/);
  });

  it('does not ask again when the columns are already confirmed', async () => {
    const suggestColumns = vi.fn();
    await parseStatement(lines, { accountKind: 'checking', suggestColumns, columns });
    expect(suggestColumns).not.toHaveBeenCalled();
  });

  it('does not ask for a file it understands', async () => {
    const suggestColumns = vi.fn();
    await parseStatement('Date,Description,Amount\n2026-11-20,A,-5.00', { accountKind: 'checking', suggestColumns });
    expect(suggestColumns).not.toHaveBeenCalled();
  });

  it('fails clearly on text that is not a statement', async () => {
    await expect(parseStatement('hello\nworld', { accountKind: 'checking' })).rejects.toThrow(/which columns/);
    await expect(parseStatement('', { accountKind: 'checking' })).rejects.toThrow();
  });
});
