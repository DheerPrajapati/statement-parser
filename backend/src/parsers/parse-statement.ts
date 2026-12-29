import { isCapitalOneCardCsv, parseCapitalOneCsv } from './capital-one-csv';
import { parseGenericCsv, readRows, UnknownColumnsError } from './generic-csv';
import { isOfx, parseOfx } from './ofx';
import type { AccountKind, ColumnMapping, ParseResult } from './types';

export interface ParseOptions {
  accountKind: AccountKind;
  // Columns confirmed by the user in an earlier attempt at this file.
  columns?: ColumnMapping;
  // Asked only when the built-in rules can't work out the columns.
  suggestColumns?: (rows: string[][]) => Promise<ColumnMapping | null>;
}

export async function parseStatement(text: string, options: ParseOptions): Promise<ParseResult> {
  const result = await detectAndParse(text, options);
  if (result.transactions.length === 0 && result.rejected.length === 0) {
    throw new Error('No transactions found in this file.');
  }
  return result;
}

async function detectAndParse(text: string, options: ParseOptions): Promise<ParseResult> {
  if (isOfx(text)) {
    return parseOfx(text);
  }
  if (isCapitalOneCardCsv(text)) {
    return parseCapitalOneCsv(text);
  }
  if (options.columns) {
    return { ...parseGenericCsv(text, options.accountKind, options.columns), columns: options.columns };
  }

  try {
    return parseGenericCsv(text, options.accountKind);
  } catch (error) {
    if (!(error instanceof UnknownColumnsError) || !options.suggestColumns) {
      throw error;
    }

    const rows = readRows(text).map((row) => row.cells);
    if (rows.length === 0) {
      throw new Error('This file is empty.');
    }
    let columns: ColumnMapping | null;
    try {
      columns = await options.suggestColumns(rows);
    } catch (llmError) {
      throw new Error(`${error.message} The LLM could not help either: ${(llmError as Error).message}`);
    }
    if (!columns) {
      throw error;
    }

    const result = parseGenericCsv(text, options.accountKind, columns);
    result.warnings.unshift('The column names were not recognized, so an LLM picked the columns.');
    return { ...result, columns };
  }
}
