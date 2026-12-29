import { detectDateOrder, parseDate } from './parse-date';
import { detectDecimalMark, parseAmount } from './parse-amount';
import type { ColumnMapping } from './types';

type Field = Exclude<keyof ColumnMapping, 'headerRow'>;

// Header names banks use, best match first.
const HEADER_NAMES: Record<Field, string[]> = {
  transactionDate: ['transaction date', 'trans date', 'date of transaction', 'purchase date', 'started date', 'date', 'date time', 'datetime', 'transaction date time', 'created'],
  postedDate: ['posted date', 'post date', 'posting date', 'date posted', 'clearing date', 'settlement date', 'booking date', 'completed date', 'process date', 'effective date', 'value date'],
  description: ['description', 'transaction description', 'original description', 'merchant name', 'merchant', 'payee', 'payee name', 'name', 'narrative', 'narration', 'particulars', 'transaction details', 'details', 'counter party', 'counterparty', 'memo', 'reference', 'transaction'],
  amount: ['amount', 'transaction amount', 'amt', 'billing amount', 'net amount', 'value', 'net'],
  debit: ['debit', 'debits', 'debit amount', 'amount debit', 'withdrawal', 'withdrawals', 'withdrawal amount', 'withdrawal amt', 'money out', 'paid out', 'charge', 'charges', 'spent'],
  credit: ['credit', 'credits', 'credit amount', 'amount credit', 'deposit', 'deposits', 'deposit amount', 'deposit amt', 'money in', 'paid in', 'payment', 'payments', 'received'],
  type: ['type', 'transaction type', 'debit credit', 'credit debit', 'credit or debit', 'credit debit indicator', 'dr cr', 'cr dr', 'transaction', 'details'],
  category: ['category', 'transaction category', 'merchant category'],
  card: ['card no', 'card number', 'card', 'last 4', 'card last 4'],
  status: ['status', 'state', 'transaction status'],
  currency: ['currency', 'currency code'],
};

const MAX_PREAMBLE_ROWS = 40;

export function findColumns(rows: string[][]): ColumnMapping | null {
  return findByHeader(rows) ?? findByContent(rows);
}

// Some banks put account details or a summary above the real header, so look for the first row that
// names a date, a description and an amount.
function findByHeader(rows: string[][]): ColumnMapping | null {
  for (let i = 0; i < Math.min(rows.length, MAX_PREAMBLE_ROWS); i++) {
    const names = rows[i].map(normalizeHeader);
    const used = new Set<number>();
    const pick = (field: Field): number | undefined => {
      for (const wanted of HEADER_NAMES[field]) {
        const index = names.findIndex((name, j) => name === wanted && !used.has(j));
        if (index >= 0) {
          used.add(index);
          return index;
        }
      }
      return undefined;
    };

    let transactionDate = pick('transactionDate');
    const postedDate = pick('postedDate');
    transactionDate ??= postedDate;

    const debit = pick('debit');
    const credit = pick('credit');
    const amount = debit !== undefined && credit !== undefined ? undefined : pick('amount');
    const description = pick('description');

    const hasAmount = amount !== undefined || (debit !== undefined && credit !== undefined);
    if (transactionDate === undefined || description === undefined || !hasAmount) {
      continue;
    }

    return {
      headerRow: i,
      transactionDate,
      postedDate,
      description,
      ...(amount !== undefined ? { amount } : { debit, credit }),
      type: pick('type'),
      category: pick('category'),
      card: pick('card'),
      status: pick('status'),
      currency: pick('currency'),
    };
  }
  return null;
}

// Files with no header at all (Wells Fargo): one column of dates, one of amounts, one of text.
// Two amount columns could be amount and balance in either order, so that isn't guessed here.
function findByContent(rows: string[][]): ColumnMapping | null {
  const width = Math.max(0, ...rows.map((row) => row.length));
  const dates: number[] = [];
  const amounts: number[] = [];
  let description: number | undefined;
  let longestText = 0;

  for (let column = 0; column < width; column++) {
    const values = rows.map((row) => row[column] ?? '').filter((value) => value !== '');
    if (values.length < rows.length * 0.9 || values.length === 0) {
      continue;
    }
    const { order } = detectDateOrder(values);
    const mark = detectDecimalMark(values);
    if (values.every((value) => parseDate(value, order))) {
      dates.push(column);
    } else if (values.every((value) => parseAmount(value, mark) !== null)) {
      // Whole numbers only is more likely a check or reference number.
      if (values.some((value) => /[.,]\d{2}\b/.test(value))) amounts.push(column);
    } else {
      const averageLength = values.join('').length / values.length;
      if (averageLength > longestText) {
        longestText = averageLength;
        description = column;
      }
    }
  }

  if (dates.length === 0 || amounts.length !== 1 || description === undefined || longestText < 4) {
    return null;
  }
  return { headerRow: null, transactionDate: dates[0], postedDate: dates[1], amount: amounts[0], description };
}

function normalizeHeader(header: string): string {
  return header
    .replace(/([a-z])([A-Z])/g, '$1 $2') // transactionDate
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ') // Amount (USD)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^(amount|debit|credit) (usd|cad|gbp|eur|aud|inr)$/, '$1')
    .trim();
}
