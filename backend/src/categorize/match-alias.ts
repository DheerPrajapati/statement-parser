export interface Alias {
  pattern: string;
  merchantId: number;
  source: string;
}

export function matchAlias(cleanedDescription: string, aliases: Alias[]): Alias | null {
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

export function confidenceFor(alias: Alias): number {
  if (alias.source === 'user_correction') {
    return 0.98;
  }
  return 0.9;
}
