export type DecimalMark = '.' | ',';

// "1.234,56" (much of Europe) or "1,234.56". Looks at the whole column, since "1,234" alone is unclear.
export function detectDecimalMark(values: string[]): DecimalMark {
  let commas = 0;
  let dots = 0;
  for (const value of values) {
    const digits = value.replace(/[^\d.,]/g, '');
    if (/,\d{1,2}$/.test(digits)) commas++;
    if (/\.\d{1,2}$/.test(digits)) dots++;
  }
  return commas > dots ? ',' : '.';
}

// Signed whole cents, or null when the value isn't an amount.
// Understands $1,299.99  -5.00  5.00-  (5.00)  5.00 CR  5.00 DR
export function parseAmount(value: string, decimalMark: DecimalMark): number | null {
  let text = value.trim().replace(/\u2212/g, '-');
  let isNegative = false;

  const suffix = /\b(cr|dr)\.?$/i.exec(text) ?? /\d(cr|dr)\.?$/i.exec(text);
  if (suffix) {
    isNegative = suffix[1].toLowerCase() === 'dr';
    text = text.replace(/(cr|dr)\.?$/i, '');
  }
  if (/^\(.*\)$/.test(text.trim())) {
    isNegative = true;
    text = text.trim().slice(1, -1);
  }

  // Currency symbols and codes, and the spaces and apostrophes some countries group digits with.
  text = text.replace(/\p{Sc}|\b[A-Z]{3}\b/gu, '').replace(/[\s'’]/g, '');

  if (/^-|-$/.test(text)) {
    isNegative = true;
  }
  text = text.replace(/^[+-]|[+-]$/g, '');

  if (decimalMark === ',') {
    text = text.replace(/[.,]/g, (mark) => (mark === ',' ? '.' : ','));
  }
  if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d{1,2}0*)?$/.test(text) || !/\d/.test(text)) {
    return null;
  }

  const cents = Math.round(Number(text.replace(/,/g, '')) * 100);
  return isNegative && cents !== 0 ? -cents : cents;
}
