export interface Alias {
  pattern: string;
  merchantId: number;
  source: string;
}

// Returns the longest alias whose pattern appears in the description as whole words.
export function matchAlias(cleanedDescription: string, aliases: Alias[]): Alias | null {
  // Padding with spaces makes includes() match whole words only.
  const paddedDescription = ` ${cleanedDescription} `;

  let bestMatch: Alias | null = null;
  for (const alias of aliases) {
    const isMatch = paddedDescription.includes(` ${alias.pattern} `);
    const isLonger = bestMatch === null || alias.pattern.length > bestMatch.pattern.length;
    if (isMatch && isLonger) {
      bestMatch = alias;
    }
  }
  return bestMatch;
}

// Aliases from your own corrections are trusted more than seeded ones.
export function confidenceFor(alias: Alias): number {
  if (alias.source === 'user_correction') {
    return 0.98;
  }
  return 0.9;
}
