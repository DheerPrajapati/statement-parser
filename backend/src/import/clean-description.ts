export function cleanDescription(rawDescription: string): string {
  let text = rawDescription.toLowerCase();

  text = text.replace(/[^a-z0-9 ]/g, ' ');

  text = text.replace(/\b\d+\b/g, ' ');

  text = text.replace(/\s+/g, ' ').trim();

  return text;
}
