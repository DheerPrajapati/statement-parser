export type DateOrder = 'mdy' | 'dmy';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/;

// 03/04/2026 is March 4 in the US and 3 April elsewhere. One date with a day above 12 settles it.
export function detectDateOrder(values: string[]): { order: DateOrder; isGuess: boolean } {
  let mdy = 0;
  let dmy = 0;
  let numeric = 0;
  let dotted = 0;

  for (const value of values) {
    const match = NUMERIC_DATE.exec(stripTime(value));
    if (!match) {
      continue;
    }
    numeric++;
    if (value.includes('.')) dotted++;
    if (Number(match[1]) > 12) dmy++;
    if (Number(match[2]) > 12) mdy++;
  }

  if (mdy !== dmy) {
    return { order: mdy > dmy ? 'mdy' : 'dmy', isGuess: mdy > 0 && dmy > 0 };
  }
  // 03.04.2026 is only written day first.
  if (numeric > 0 && dotted === numeric) {
    return { order: 'dmy', isGuess: false };
  }
  return { order: 'mdy', isGuess: numeric > 0 };
}

// Returns YYYY-MM-DD, or null when the value isn't a real calendar day.
export function parseDate(value: string, order: DateOrder): string | null {
  const text = stripTime(value);

  let match = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/.exec(text) ?? /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (match) {
    return toIso(match[1], match[2], match[3]);
  }

  match = NUMERIC_DATE.exec(text);
  if (match) {
    return order === 'mdy' ? toIso(match[3], match[1], match[2]) : toIso(match[3], match[2], match[1]);
  }

  // Nov 20, 2026
  match = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i.exec(text);
  if (match) {
    return toIso(match[3], monthNumber(match[1]), match[2]);
  }

  // 20 Nov 2026 or 20-Nov-26
  match = /^(\d{1,2})[ -]([a-z]{3,9})\.?[ -](\d{4}|\d{2})$/i.exec(text);
  if (match) {
    return toIso(match[3], monthNumber(match[2]), match[1]);
  }
  return null;
}

function stripTime(value: string): string {
  return value.trim().replace(/[T ]\d{1,2}:\d{2}.*$/, '');
}

function monthNumber(name: string): string {
  return String(MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1);
}

function toIso(year: string, month: string, day: string): string | null {
  const fullYear = year.length === 2 ? `20${year}` : year;
  const iso = `${fullYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  const isRealDay = !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso;
  return isRealDay ? iso : null;
}
