import { parse } from 'csv-parse/sync';
import { findColumns } from './find-columns';
import { detectDecimalMark, parseAmount } from './parse-amount';
import { detectDateOrder, parseDate } from './parse-date';
import { resolveSigns } from './resolve-signs';
import type { AccountKind, ColumnMapping, NormalizedTransaction, ParseResult, RejectedRow } from './types';

export const GENERIC_CSV = 'generic_csv';

export class UnknownColumnsError extends Error {}

interface CsvRow {
  cells: string[];
  line: number;
}

export function parseGenericCsv(text: string, kind: AccountKind, columns?: ColumnMapping): ParseResult {
  const rows = readRows(text);
  const mapping = columns ?? findColumns(rows.map((row) => row.cells));
  if (!mapping) {
    throw new UnknownColumnsError('Could not tell which columns hold the date, description and amount.');
  }

  const header = mapping.headerRow === null ? [] : rows[mapping.headerRow].cells;
  const dataRows = mapping.headerRow === null ? rows : rows.slice(mapping.headerRow + 1);
  const cell = (row: CsvRow, column: number | undefined) => (column === undefined ? '' : (row.cells[column] ?? ''));

  const dateOrder = detectDateOrder(dataRows.map((row) => cell(row, mapping.transactionDate)));
  const decimalMark = detectDecimalMark(
    dataRows.flatMap((row) => [mapping.amount, mapping.debit, mapping.credit].map((column) => cell(row, column)))
  );

  const good: { transaction: NormalizedTransaction; row: CsvRow; type: string }[] = [];
  const rejected: RejectedRow[] = [];
  let pendingCount = 0;

  for (const row of dataRows) {
    try {
      // A pending charge comes back later with another date or amount and would be saved twice.
      if (/^pending/i.test(cell(row, mapping.status))) {
        pendingCount++;
        throw new Error('Pending transaction');
      }

      const transactionDate = readDate(cell(row, mapping.transactionDate));
      const posted = cell(row, mapping.postedDate);
      const description = cell(row, mapping.description).replace(/\s+/g, ' ');
      if (!description) {
        throw new Error('Missing description');
      }

      good.push({
        row,
        type: cell(row, mapping.type),
        transaction: {
          transactionDate,
          postedDate: posted ? readDate(posted) : null,
          amountCents: readAmount(row),
          rawDescription: description,
          cardLast4: /(\d{4})$/.exec(cell(row, mapping.card))?.[1] ?? null,
          bankCategory: cell(row, mapping.category) || null,
          externalId: null,
          raw: toRecord(header, row.cells),
        },
      });
    } catch (error) {
      reject(row, (error as Error).message);
    }
  }

  // Mostly unreadable rows mean the columns were misread, so don't save the few that happened to fit.
  const unreadable = rejected.length - pendingCount;
  if (unreadable > good.length) {
    const example = rejected.find((r) => r.reason !== 'Pending transaction');
    throw new UnknownColumnsError(
      `Could not read ${unreadable} of ${dataRows.length} rows. First problem: line ${example?.line}, ${example?.reason}`
    );
  }

  const warnings: string[] = [];
  if (dateOrder.isGuess && good.length > 0) {
    warnings.push(`Dates like ${cell(good[0].row, mapping.transactionDate)} were read as ${dateOrder.order === 'mdy' ? 'month/day' : 'day/month'}.`);
  }
  const currencies = new Set(good.map(({ row }) => cell(row, mapping.currency)).filter(Boolean));
  if (currencies.size > 1) {
    warnings.push(`The file mixes currencies (${[...currencies].join(', ')}). Amounts are not converted.`);
  }

  let transactions = good.map((g) => g.transaction);
  if (mapping.amount !== undefined) {
    const signs = resolveSigns(
      good.map(({ transaction, type }) => ({
        amountCents: transaction.amountCents,
        type,
        description: transaction.rawDescription,
      })),
      kind
    );
    if (signs.warning) warnings.push(signs.warning);

    transactions = [];
    signs.amounts.forEach((amountCents, i) => {
      if (amountCents === null) {
        reject(good[i].row, `Can't tell money in from money out: type "${good[i].type}"`);
      } else {
        transactions.push({ ...good[i].transaction, amountCents });
      }
    });
  }

  rejected.sort((a, b) => a.line - b.line);
  return { format: GENERIC_CSV, transactions, rejected, warnings };

  function reject(row: CsvRow, reason: string) {
    rejected.push({ line: row.line, reason, raw: toRecord(header, row.cells) });
  }

  function readDate(value: string): string {
    const date = parseDate(value, dateOrder.order);
    if (!date) {
      throw new Error(`Bad date: "${value}"`);
    }
    return date;
  }

  function readAmount(row: CsvRow): number {
    if (mapping!.amount !== undefined) {
      return toCents(cell(row, mapping!.amount));
    }
    // Some banks fill the unused column with 0.00, and some write credits as negatives.
    const debitText = cell(row, mapping!.debit);
    const creditText = cell(row, mapping!.credit);
    const debit = debitText ? Math.abs(toCents(debitText)) : 0;
    const credit = creditText ? Math.abs(toCents(creditText)) : 0;
    if (!debitText && !creditText) {
      throw new Error('Row has neither debit nor credit');
    }
    if (debit && credit) {
      throw new Error('Row has both debit and credit');
    }
    return debit ? -debit : credit;
  }

  function toCents(value: string): number {
    const cents = parseAmount(value, decimalMark);
    if (cents === null) {
      throw new Error(`Bad amount: "${value}"`);
    }
    return cents;
  }
}

export function readRows(text: string): CsvRow[] {
  const records = parse(text, {
    bom: true,
    delimiter: detectDelimiter(text),
    trim: true,
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
    info: true,
  }) as unknown as { record: string[]; info: { lines: number } }[];

  return records
    .map(({ record, info }) => ({ cells: record, line: info.lines }))
    .filter(({ cells }) => cells.some((value) => value !== ''));
}

// The right delimiter splits the most lines into the same number of columns.
function detectDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '').slice(0, 50);
  let best = ',';
  let bestScore = 0;

  for (const delimiter of [',', ';', '\t', '|']) {
    const linesByCount = new Map<number, number>();
    for (const line of lines) {
      const count = line.replace(/"[^"]*"/g, '').split(delimiter).length - 1;
      if (count > 0) {
        linesByCount.set(count, (linesByCount.get(count) ?? 0) + 1);
      }
    }
    for (const [count, lineCount] of linesByCount) {
      const score = lineCount * 100 + count;
      if (count >= 2 && score > bestScore) {
        bestScore = score;
        best = delimiter;
      }
    }
  }
  return best;
}

function toRecord(header: string[], cells: string[]): Record<string, string> {
  const record: Record<string, string> = {};
  cells.forEach((value, i) => {
    const name = header[i] || `Column ${i + 1}`;
    record[name in record ? `${name} (${i + 1})` : name] = value;
  });
  return record;
}
