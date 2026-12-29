import type { AccountKind } from './types';

export interface SignInput {
  amountCents: number;
  type: string;
  description: string;
}

export interface SignResult {
  // null for a row whose direction can't be worked out
  amounts: (number | null)[];
  warning: string | null;
}

const CARD_PAYMENT = /payment.*thank you|thank you.*payment|auto ?pay|(online|mobile|electronic|internet) (payment|pymt)|payment received/i;

// Banks disagree about signs: Chase cards export purchases as -5.00, Amex and Discover as 5.00, and
// Capital One 360 leaves every amount positive and says Debit or Credit in another column.
// This settles on one rule: negative = money out.
export function resolveSigns(rows: SignInput[], kind: AccountKind): SignResult {
  const directions = rows.map((row) => directionOf(row.type, kind));
  const hasNegative = rows.some((row) => row.amountCents < 0);
  const knownCount = directions.filter((d) => d !== null).length;

  // Unsigned amounts plus a debit/credit column.
  const unsignedWithTypes = !hasNegative && directions.includes('out') && directions.includes('in');
  if (unsignedWithTypes || (!hasNegative && rows.length > 0 && knownCount === rows.length)) {
    return {
      amounts: rows.map((row, i) => {
        if (directions[i] === null) return null;
        return directions[i] === 'out' ? negate(row.amountCents) : row.amountCents;
      }),
      warning: null,
    };
  }

  // Signed amounts: does the file's own debit/credit column agree with our rule?
  const byType = vote(rows, directions);
  if (byType !== null) {
    return apply(rows, byType.flip, byType.isClear ? null : 'The debit/credit column and the amount signs disagree on some rows.');
  }

  if (kind !== 'credit_card') {
    const warning = hasNegative ? null : 'Every amount is positive, so all rows would be saved as money in.';
    return apply(rows, false, warning);
  }

  // On a card, paying the bill is money in and has the opposite sign to purchases.
  const byPayment = vote(rows, rows.map((row) => (CARD_PAYMENT.test(row.description) ? 'in' : null)));
  if (byPayment !== null && byPayment.isClear) {
    return apply(rows, byPayment.flip, null);
  }

  // Otherwise assume most rows on a card are purchases.
  const nonZero = rows.filter((row) => row.amountCents !== 0);
  const positives = nonZero.filter((row) => row.amountCents > 0).length;
  const flip = positives > nonZero.length / 2;
  const majority = Math.max(positives, nonZero.length - positives);
  const isClear = nonZero.length >= 3 && majority / nonZero.length >= 0.8;
  return apply(rows, flip, isClear ? null : 'The file does not say which amounts are purchases and which are payments or refunds.');
}

type Direction = 'in' | 'out';

function directionOf(type: string, kind: AccountKind): Direction | null {
  const text = type.toLowerCase().replace(/[^a-z]+/g, ' ').replace('credit card', 'card').trim();
  const words = new Set(text.split(' '));
  const has = (...options: string[]) => options.some((word) => words.has(word));

  if (has('debit', 'dr', 'purchase', 'sale', 'withdrawal', 'fee')) return has('credit', 'refund') ? null : 'out';
  if (has('credit', 'cr', 'deposit', 'refund', 'return')) return 'in';
  if (kind === 'credit_card' && has('payment')) return 'in';
  return null;
}

function vote(rows: SignInput[], directions: (Direction | null)[]) {
  let agree = 0;
  let disagree = 0;
  for (let i = 0; i < rows.length; i++) {
    const amount = rows[i].amountCents;
    if (directions[i] === null || amount === 0) {
      continue;
    }
    if ((directions[i] === 'in') === amount > 0) agree++;
    else disagree++;
  }
  const total = agree + disagree;
  if (total === 0) {
    return null;
  }
  return { flip: disagree > agree, isClear: Math.max(agree, disagree) / total >= 0.9 };
}

function apply(rows: SignInput[], flip: boolean, warning: string | null): SignResult {
  return { amounts: rows.map((row) => (flip ? negate(row.amountCents) : row.amountCents)), warning };
}

// Avoids -0
function negate(cents: number): number {
  return cents === 0 ? 0 : -cents;
}
