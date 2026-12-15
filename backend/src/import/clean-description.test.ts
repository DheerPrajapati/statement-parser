import { describe, expect, it } from 'vitest';
import { cleanDescription } from './clean-description';

describe('cleanDescription', () => {
  it('lowercases and turns punctuation into spaces', () => {
    expect(cleanDescription("TRADER JOE'S")).toBe('trader joe s');
  });

  it('removes store numbers', () => {
    expect(cleanDescription("TRADER JOE'S #552")).toBe('trader joe s');
    expect(cleanDescription('STARBUCKS STORE 0042, SEATTLE')).toBe('starbucks store seattle');
  });

  it('keeps words that mix letters and digits', () => {
    expect(cleanDescription('7ELEVEN 1234')).toBe('7eleven');
  });

  it('collapses extra spaces', () => {
    expect(cleanDescription('  COSTCO   WHSE  ')).toBe('costco whse');
  });
});
