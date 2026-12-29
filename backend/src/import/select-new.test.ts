import { describe, expect, it } from 'vitest';
import { selectNew } from './select-new';

const row = (dedupKey: string, externalId: string | null = null) => ({ dedupKey, externalId });

describe('selectNew', () => {
  it('without bank ids, skips rows with the same key', () => {
    expect(selectNew([row('coffee|1'), row('coffee|2')], [row('coffee|1')])).toEqual([row('coffee|2')]);
  });

  it('skips a bank id that is already saved, even if the description changed', () => {
    expect(selectNew([row('new text|1', 'A')], [row('old text|1', 'A')])).toEqual([]);
  });

  it('keeps an identical purchase with a different bank id, under the next free key', () => {
    expect(selectNew([row('coffee|1', 'B')], [row('coffee|1', 'A')])).toEqual([row('coffee|2', 'B')]);
  });

  it('matches CSV against OFX in both directions', () => {
    expect(selectNew([row('coffee|1')], [row('coffee|1', 'A')])).toEqual([]);
    expect(selectNew([row('coffee|1', 'A')], [row('coffee|1')])).toEqual([]);
  });

  it('saves a bank id once when a file repeats it', () => {
    expect(selectNew([row('coffee|1', 'A'), row('coffee|2', 'A')], [])).toEqual([row('coffee|1', 'A')]);
  });
});
