import { describe, expect, it } from 'vitest';
import { decodeFile } from './decode-file';
import { detectDecimalMark, parseAmount } from './parse-amount';
import { detectDateOrder, parseDate } from './parse-date';

describe('parseAmount', () => {
  it.each([
    ['15.30', 1530],
    ['$1,299.99', 129999],
    ['-$5.00', -500],
    ['$-5.00', -500],
    ['5.00-', -500],
    ['(5.00)', -500],
    ['($1,000.00)', -100000],
    ['5.00 CR', 500],
    ['5.00DR', -500],
    ['+7', 700],
    ['.50', 50],
    ['USD 12.00', 1200],
    ['0.00', 0],
  ])('reads %s', (text, cents) => {
    expect(parseAmount(text, '.')).toBe(cents);
  });

  it('reads European amounts', () => {
    expect(parseAmount('-1.234,56', ',')).toBe(-123456);
    expect(parseAmount('12,5 €', ',')).toBe(1250);
    expect(parseAmount("1'234,50", ',')).toBe(123450);
  });

  it.each(['', 'abc', '-', '1,23,4.00', '1.234', '12/01'])('refuses %j', (text) => {
    expect(parseAmount(text, '.')).toBeNull();
  });

  it('works out the decimal mark from the whole column', () => {
    expect(detectDecimalMark(['1.234,56', '7,00'])).toBe(',');
    expect(detectDecimalMark(['1,234.56', '1,234'])).toBe('.');
  });
});

describe('parseDate', () => {
  it.each([
    ['2026-11-20', '2026-11-20'],
    ['2026/11/20', '2026-11-20'],
    ['20261120', '2026-11-20'],
    ['11/20/2026', '2026-11-20'],
    ['1/2/26', '2026-01-02'],
    ['Nov 20, 2026', '2026-11-20'],
    ['20 Nov 2026', '2026-11-20'],
    ['20-Nov-26', '2026-11-20'],
    ['2026-11-20T10:11:12Z', '2026-11-20'],
    ['11/20/2026 09:30 AM', '2026-11-20'],
    ['02/30/2026', null],
    ['Total', null],
  ])('reads %s', (text, expected) => {
    expect(parseDate(text, 'mdy')).toBe(expected);
  });

  it('works out day/month order, and says when it is a guess', () => {
    expect(detectDateOrder(['03/04/2026', '25/04/2026'])).toEqual({ order: 'dmy', isGuess: false });
    expect(detectDateOrder(['03/04/2026', '04/25/2026'])).toEqual({ order: 'mdy', isGuess: false });
    expect(detectDateOrder(['03/04/2026'])).toEqual({ order: 'mdy', isGuess: true });
    expect(detectDateOrder(['03.04.2026'])).toEqual({ order: 'dmy', isGuess: false });
    expect(detectDateOrder(['2026-03-04'])).toEqual({ order: 'mdy', isGuess: false });
  });
});

describe('decodeFile', () => {
  it('falls back to Windows-1252 and strips byte-order marks', () => {
    expect(decodeFile(new Uint8Array([0x43, 0x61, 0x66, 0xe9]))).toBe('Café');
    expect(decodeFile(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toBe('A');
    expect(decodeFile(new Uint8Array([0xff, 0xfe, 0x41, 0x00]))).toBe('A');
  });

  it('explains what to do with a PDF or Excel file', () => {
    expect(() => decodeFile(new TextEncoder().encode('%PDF-1.7'))).toThrow(/CSV or OFX/);
    expect(() => decodeFile(new TextEncoder().encode('PK\x03\x04'))).toThrow(/Save the sheet as CSV/);
  });
});
