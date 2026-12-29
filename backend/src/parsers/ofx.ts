import { parseAmount, detectDecimalMark } from './parse-amount';
import { parseDate } from './parse-date';
import type { AccountKind, NormalizedTransaction, ParseResult, RejectedRow } from './types';

export const OFX = 'ofx';

export function isOfx(text: string): boolean {
  return /<OFX>/i.test(text) || /^\s*OFXHEADER:/i.test(text);
}

// Reads OFX 1.x (SGML, where most tags are never closed), OFX 2.x (XML), and QFX/QBO, which are OFX
// with a few extra tags. An XML parser would choke on 1.x, so this walks the tags itself.
export function parseOfx(text: string): ParseResult {
  const transactions: NormalizedTransaction[] = [];
  const rejected: RejectedRow[] = [];
  const accountIds = new Set<string>();

  let accountKind: AccountKind = 'checking';
  let accountId = '';
  let insideOwnAccount = false;
  let current: Record<string, string> | null = null;
  let currentLine = 0;
  const parsed: { fields: Record<string, string>; line: number }[] = [];

  let line = 1;
  let lastIndex = 0;
  for (const match of text.matchAll(/<(\/?)([A-Za-z0-9_.]+)[^>]*>([^<]*)/g)) {
    for (let i = lastIndex; i < match.index; i++) {
      if (text[i] === '\n') line++;
    }
    lastIndex = match.index;

    const isClosing = match[1] === '/';
    const tag = match[2].toUpperCase();
    const value = decodeEntities(match[3].trim());

    if (tag === 'STMTTRN') {
      if (current) parsed.push({ fields: current, line: currentLine });
      current = isClosing ? null : {};
      currentLine = line;
    } else if (tag === 'BANKTRANLIST' && isClosing) {
      if (current) parsed.push({ fields: current, line: currentLine });
      current = null;
    } else if (current) {
      // First one wins; transfers nest a second account's tags inside the transaction.
      if (!isClosing && value && !(tag in current)) current[tag] = value;
    } else if (tag === 'BANKACCTFROM' || tag === 'CCACCTFROM') {
      insideOwnAccount = !isClosing;
      if (tag === 'CCACCTFROM') accountKind = 'credit_card';
    } else if (insideOwnAccount && tag === 'ACCTID' && value) {
      accountId = value;
      accountIds.add(value);
    } else if (insideOwnAccount && tag === 'ACCTTYPE' && value.toUpperCase() === 'SAVINGS') {
      accountKind = 'savings';
    }
  }

  if (accountIds.size > 1) {
    throw new Error(`This file covers ${accountIds.size} accounts. Export one account at a time.`);
  }

  const decimalMark = detectDecimalMark(parsed.map((p) => p.fields.TRNAMT ?? ''));
  for (const { fields, line } of parsed) {
    try {
      transactions.push(convert(fields, decimalMark));
    } catch (error) {
      rejected.push({ line, reason: (error as Error).message, raw: fields });
    }
  }

  // The spec says negative = money out, but some banks export debits as positive.
  const warnings: string[] = [];
  const debits = transactions.filter((t) => t.raw.TRNTYPE === 'DEBIT' && t.amountCents !== 0);
  if (debits.length > 0 && debits.every((t) => t.amountCents > 0)) {
    for (const t of transactions) {
      const isCredit = ['CREDIT', 'DEP', 'DIRECTDEP', 'PAYMENT'].includes(t.raw.TRNTYPE);
      if (t.amountCents > 0 && !isCredit) t.amountCents = -t.amountCents;
      else if (t.amountCents < 0 && isCredit) t.amountCents = -t.amountCents;
    }
    warnings.push('This bank marks debits as positive amounts, so they were switched to money out.');
  }

  const digits = accountId.replace(/\D/g, '');
  return {
    format: OFX,
    transactions,
    rejected,
    warnings,
    accountKind,
    accountLast4: digits.length >= 4 ? digits.slice(-4) : null,
  };
}

function convert(fields: Record<string, string>, decimalMark: '.' | ','): NormalizedTransaction {
  const postedDate = toDate(fields.DTPOSTED);
  if (!postedDate) {
    throw new Error(`Bad DTPOSTED: "${fields.DTPOSTED ?? ''}"`);
  }
  const amountCents = parseAmount(fields.TRNAMT ?? '', decimalMark);
  if (amountCents === null) {
    throw new Error(`Bad TRNAMT: "${fields.TRNAMT ?? ''}"`);
  }

  // NAME is cut at 32 characters; MEMO often repeats it in full.
  const name = fields.NAME ?? '';
  const memo = fields.MEMO ?? '';
  const description = !name || memo.toLowerCase().startsWith(name.toLowerCase()) ? memo : name;
  if (!description) {
    throw new Error('Missing NAME and MEMO');
  }

  return {
    transactionDate: toDate(fields.DTUSER) ?? postedDate,
    postedDate,
    amountCents,
    rawDescription: description,
    cardLast4: null,
    bankCategory: null,
    externalId: fields.FITID ?? null,
    raw: fields,
  };
}

// 20261120120000.000[-5:EST] -> 2026-11-20
function toDate(value: string | undefined): string | null {
  return /^\d{8}/.test(value ?? '') ? parseDate(value!.slice(0, 8), 'mdy') : null;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]{1,5});/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d{1,6});/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}
