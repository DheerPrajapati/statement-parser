/**
 * Turns a messy bank description into a simple, consistent string that's easy to match.
 *
 *   "TRADER JOE'S #552"              -> "trader joe s"
 *   "STARBUCKS STORE 0042, SEATTLE"  -> "starbucks store seattle"
 *   "COSTCO WHSE #1234"              -> "costco whse"
 *
 * The merchant aliases in seed.ts (like 'trader joe s') are written in this same style,
 * so if you change the rules here, check those patterns still match.
 */
export function cleanDescription(rawDescription: string): string {
  let text = rawDescription.toLowerCase();

  // Replace anything that isn't a letter, digit or space with a space: "joe's #552" -> "joe s  552"
  text = text.replace(/[^a-z0-9 ]/g, ' ');

  // Remove words that are only digits, like store numbers: "joe s  552" -> "joe s  "
  // (Words that mix letters and digits, like "7eleven", are kept.)
  text = text.replace(/\b\d+\b/g, ' ');

  // Turn runs of spaces into one space, and trim the ends: "joe s  " -> "joe s"
  text = text.replace(/\s+/g, ' ').trim();

  return text;
}
