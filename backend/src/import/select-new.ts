export interface ExistingRow {
  dedupKey: string;
  externalId: string | null;
}

export interface CandidateRow {
  dedupKey: string; // ends in |1, |2... (see makeDedupKeys)
  externalId: string | null;
}

// Picks the rows that aren't saved yet.
// OFX rows carry the bank's own transaction id, which is the best evidence there is. CSV rows don't,
// so if either side lacks an id, compare date + amount + description instead.
export function selectNew<T extends CandidateRow>(candidates: T[], existing: ExistingRow[]): T[] {
  const savedIds = new Set(existing.map((row) => row.externalId).filter((id) => id !== null));
  const savedIdByKey = new Map(existing.map((row) => [row.dedupKey, row.externalId]));

  const newRows: T[] = [];
  for (const row of candidates) {
    if (row.externalId !== null && savedIds.has(row.externalId)) {
      continue;
    }

    let dedupKey = row.dedupKey;
    if (savedIdByKey.has(dedupKey)) {
      const savedId = savedIdByKey.get(dedupKey);
      if (row.externalId === null || savedId === null) {
        continue;
      }
      // Two different bank ids: a second identical purchase. Give it the next free number.
      const [, base, count] = /^(.*)\|(\d+)$/s.exec(dedupKey)!;
      let next = Number(count);
      while (savedIdByKey.has(dedupKey)) {
        next++;
        dedupKey = `${base}|${next}`;
      }
    }

    if (row.externalId !== null) {
      savedIds.add(row.externalId);
    }
    savedIdByKey.set(dedupKey, row.externalId);
    newRows.push({ ...row, dedupKey });
  }
  return newRows;
}
