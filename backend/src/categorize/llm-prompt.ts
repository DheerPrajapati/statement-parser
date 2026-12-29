export interface Example {
  description: string;
  category: string;
}

export interface TransactionToCategorize {
  key: string;
  description: string;
  amountCents: number;
  bankCategory: string | null;
}

// Change this whenever the prompt changes, so predictions record which prompt made them.
export const PROMPT_VERSION = 'prompt-v2';

export const SYSTEM_PROMPT = `You categorize personal credit card and bank account transactions.
For each transaction, pick exactly one category from the allowed list.
Give a confidence from 0 to 1 that reflects how sure you are; use low values when the description is ambiguous.
The bank's own category is only a hint and is often too broad.
Negative amounts are money out, such as purchases. Positive amounts are money in, such as pay, card payments or refunds.
Follow the user's past labels when a transaction looks like one of them.`;

export function buildUserPrompt(
  categories: string[],
  examples: Example[],
  transactions: TransactionToCategorize[]
): string {
  const exampleLines = examples.map((e) => `- "${e.description}" -> ${e.category}`).join('\n');
  const transactionLines = transactions
    .map((t) => {
      const amount = (t.amountCents / 100).toFixed(2);
      return `- key=${t.key} | "${t.description}" | amount ${amount} | bank category: ${t.bankCategory ?? 'none'}`;
    })
    .join('\n');

  return [
    `Allowed categories: ${categories.join(', ')}`,
    '',
    'Past labels from the user:',
    exampleLines || '(none yet)',
    '',
    'Transactions to categorize:',
    transactionLines,
  ].join('\n');
}