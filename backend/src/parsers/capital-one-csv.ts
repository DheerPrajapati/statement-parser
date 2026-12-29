import { parse } from 'csv-parse/sync';
import type { NormalizedTransaction, ParseResult, RejectedRow } from './types';

export const CAPITAL_ONE_CARD_CSV = 'capital_one_card_csv';

const EXPECTED_HEADER = 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit';

export function isCapitalOneCardCsv(text: string): boolean {
 
  const withoutBom = text.replace('﻿', '');
  const firstLine = withoutBom.split('\n')[0].trim();
  return firstLine === EXPECTED_HEADER;
}

export function parseCapitalOneCsv(text: string): ParseResult {
  if (!isCapitalOneCardCsv(text)) {
    throw new Error('Not a Capital One card CSV. Expected the header: ' + EXPECTED_HEADER);
  }

  const rows: Record<string, string>[] = parse(text, {
    columns: true, 
    bom: true, 
    trim: true,
    skip_empty_lines: true,
    relax_column_count: true, 
  });

  const transactions: NormalizedTransaction[] = [];
  const rejected: RejectedRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const lineNumber = i + 2;

    try {
      transactions.push(convertRow(rows[i]));
    } catch (error) {
      rejected.push({ line: lineNumber, reason: (error as Error).message, raw: rows[i]});
    }
  }

  return { format: CAPITAL_ONE_CARD_CSV, transactions, rejected, warnings: [], accountKind: 'credit_card' };
}

function convertRow(row: Record<string, string>): NormalizedTransaction {
  //dates
  const transactionDate = checkDate(row['Transaction Date'], 'Transaction Date');

  let postedDate: string | null = null;
  if (row['Posted Date']) {
    postedDate = checkDate(row['Posted Date'], 'Posted Date');
  }

  //description
  const description = row['Description'];
  if (!description) {
    throw new Error('Missing Description');
  }

  //amount: exactly one of Debit or Credit must be filled in.
  const debit = row['Debit'];
  const credit = row['Credit'];

  let amountCents: number;
  if (debit && credit) {
    throw new Error('Row has both Debit and Credit');
  } else if (debit) {
    amountCents = -toCents(debit, 'Debit');
  } else if (credit) {
    amountCents = toCents(credit, 'Credit');
  } else {
    throw new Error('Row has neither Debit nor Credit');
  }

  return {
    transactionDate,
    postedDate,
    amountCents,
    rawDescription: description,
    cardLast4: row['Card No.'] || null,
    bankCategory: row['Category'] || null,
    externalId: null,
    raw: row,
  };
}

function checkDate(value: string | undefined, fieldName: string): string {
  if (!value) {
    throw new Error(`Missing ${fieldName}`);
  }

  const looksLikeADate = /^\d{4}-\d{2}-\d{2}$/.test(value);

  const isRealDay = looksLikeADate && new Date(value).toISOString().slice(0, 10) === value;

  if (!isRealDay) {
    throw new Error(`Bad ${fieldName}: "${value}"`);
  }
  return value;
}


//Turns a dollar amount like "1,299.99" into whole cents: 129999.
function toCents(value: string, fieldName: string): number {
  const cleaned = value.replace(/[$,]/g, '');

  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error(`Bad ${fieldName} amount: "${value}"`);
  }
  return Math.round(Number(cleaned) * 100);
}
