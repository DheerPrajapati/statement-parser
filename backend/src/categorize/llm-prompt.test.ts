import { describe, expect, it } from 'vitest';
import { buildUserPrompt } from './llm-prompt';

describe('buildUserPrompt', () => {
  const prompt = buildUserPrompt(
    ['Dining', 'Groceries'],
    [{ description: 'trader joe s', category: 'Groceries' }],
    [{ key: 't1', description: 'blue bottle coffee', amountCents: -650, bankCategory: 'Dining' }]
  );

  it('lists the allowed categories', () => {
    expect(prompt).toContain('Allowed categories: Dining, Groceries');
  });

  it('includes past labels as examples', () => {
    expect(prompt).toContain('- "trader joe s" -> Groceries');
  });

  it('includes each transaction with its key, amount in dollars and bank category', () => {
    expect(prompt).toContain('- key=t1 | "blue bottle coffee" | amount -6.50 | bank category: Dining');
  });

  it('says when there are no past labels', () => {
    const empty = buildUserPrompt(['Dining'], [], []);
    expect(empty).toContain('(none yet)');
  });
});
