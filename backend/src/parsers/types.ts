
/** One transaction, in the same shape no matter which bank it came from. */
export interface NormalizedTransaction {
  transactionDate: string;
  postedDate: string | null;
  amountCents: number;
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

export interface ParseResult {
  format: string;
  transactions: NormalizedTransaction[];
  rejected: RejectedRow[];
}
