import { describe, expect, it } from 'vitest';
import { confidenceFor, matchAlias, type Alias } from './match-alias';

const aliases: Alias[] = [
  { pattern: 'costco', merchantId: 1, source: 'seed' },
  { pattern: 'costco whse', merchantId: 1, source: 'seed' },
  { pattern: 'starbucks', merchantId: 2, source: 'seed' },
  { pattern: 'target', merchantId: 3, source: 'seed' },
  { pattern: 'american air', merchantId: 4, source: 'seed' },
  { pattern: 'american airlines', merchantId: 4, source: 'user_correction' },
];

describe('matchAlias', () => {
  it('finds an alias anywhere in the description', () => {
    expect(matchAlias('starbucks store seattle', aliases)?.merchantId).toBe(2);
    expect(matchAlias('sq starbucks', aliases)?.merchantId).toBe(2);
  });

  it('only matches whole words', () => {
    expect(matchAlias('targeted ads', aliases)).toBeNull();
    expect(matchAlias('american airlines', aliases)?.pattern).toBe('american airlines'); // not 'american air'
  });

  it('picks the longest matching pattern', () => {
    expect(matchAlias('costco whse', aliases)?.pattern).toBe('costco whse');
    expect(matchAlias('costco gas', aliases)?.pattern).toBe('costco');
  });

  it('returns null when nothing matches', () => {
    expect(matchAlias('crazy thai', aliases)).toBeNull();
    expect(matchAlias('', aliases)).toBeNull();
  });
});

describe('confidenceFor', () => {
  it('trusts your own corrections more than the seed list', () => {
    expect(confidenceFor(aliases[5])).toBeGreaterThan(confidenceFor(aliases[0]));
  });
});
