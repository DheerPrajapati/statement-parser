export type AccountKind = 'credit_card' | 'checking' | 'savings';

export interface NormalizedTransaction {
  transactionDate: string;
  postedDate: string | null;
  amountCents: number; // negative = money out (purchase, withdrawal), positive = money in
  rawDescription: string;
  cardLast4: string | null;
  bankCategory: string | null;
  externalId: string | null;
  raw: Record<string, string>;
}

export interface RejectedRow {
  line: number;
  reason: string;
  raw: Record<string, string>;
}

// Which column (0-based) holds what. Either `amount`, or `debit` and/or `credit`, is set.
export interface ColumnMapping {
  headerRow: number | null; // index of the header row, or null when the file has none
  transactionDate: number;
  description: number;
  postedDate?: number;
  amount?: number;
  debit?: number;
  credit?: number;
  type?: number;
  category?: number;
  card?: number;
  status?: number;
  currency?: number;
}

export interface ParseResult {
  format: string;
  transactions: NormalizedTransaction[];
  rejected: RejectedRow[];
  // Things the parser had to guess. A person should look before the rows are saved.
  warnings: string[];
  accountLast4?: string | null;
  accountKind?: AccountKind;
  // Set when an LLM picked the columns, so a confirmed import can reuse the same answer.
  columns?: ColumnMapping;
}
