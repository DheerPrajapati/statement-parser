"use client";

import { useEffect, useState } from "react";
import { getCategories, getTransactions, sendLabel, uploadStatement, type Category, type ReviewRow } from "./api";

export function ReviewPage() {
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Bumping this number makes the effect below reload the table.
  const [reloadCount, setReloadCount] = useState(0);
  const refresh = () => setReloadCount((n) => n + 1);

  useEffect(() => {
    getCategories().then(setCategories).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    getTransactions(showAll)
      .then((result) => {
        setRows(result);
        setError("");
      })
      .catch((e) => setError(e.message));
  }, [showAll, reloadCount]);

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    try {
      const result = await uploadStatement(file);
      setMessage(
        `Imported ${result.insertedRows} new, skipped ${result.duplicateRows} duplicates, ` +
          `rejected ${result.rejectedRows}, categorized ${result.categorized} by rules ` +
          `and ${result.llmCategorized} by the LLM.`
      );
      setError(result.llmError ? `LLM fallback failed: ${result.llmError}` : "");
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleLabel(row: ReviewRow, label: Parameters<typeof sendLabel>[1]) {
    try {
      await sendLabel(row.id, label);
      setError("");
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <h1 className="mr-auto text-2xl font-semibold">Review transactions</h1>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show already reviewed
        </label>
        <label className="cursor-pointer rounded bg-black px-3 py-2 text-sm text-white dark:bg-white dark:text-black">
          Upload statement
          <input type="file" accept=".csv" className="hidden" onChange={handleUpload} />
        </label>
      </div>

      {message && <p className="mb-2 text-sm text-green-700">{message}</p>}
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}

      <table className="w-full text-left text-sm">
        <thead className="border-b text-zinc-500">
          <tr>
            <th className="py-2">Date</th>
            <th>Description</th>
            <th className="text-right">Amount</th>
            <th className="pl-4">Merchant</th>
            <th>Category</th>
            <th>Review</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <TransactionRow key={row.id} row={row} categories={categories} onLabel={handleLabel} />
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="py-8 text-center text-zinc-500">Nothing to review.</p>}
    </main>
  );
}

function TransactionRow({
  row,
  categories,
  onLabel,
}: {
  row: ReviewRow;
  categories: Category[];
  onLabel: (row: ReviewRow, label: Parameters<typeof sendLabel>[1]) => void;
}) {
  const [isCorrecting, setIsCorrecting] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [merchantName, setMerchantName] = useState(row.merchantName ?? "");

  // A correction wins over the prediction when showing the category.
  const correctedName = categories.find((c) => c.id === row.label?.correctedCategoryId)?.name;
  const categoryText = correctedName ?? row.prediction?.categoryName ?? "—";

  return (
    <tr className="border-b align-top">
      <td className="py-2 whitespace-nowrap">{row.transactionDate}</td>
      <td>
        {row.rawDescription}
        {row.bankCategory && <div className="text-xs text-zinc-500">Bank says: {row.bankCategory}</div>}
      </td>
      <td className={`text-right whitespace-nowrap ${row.amountCents > 0 ? "text-green-700" : ""}`}>
        {(row.amountCents / 100).toFixed(2)}
      </td>
      <td className="pl-4">{row.merchantName ?? "—"}</td>
      <td>
        {categoryText}
        {row.prediction && !correctedName && (
          <div className="text-xs text-zinc-500">
            {row.prediction.source}, {Math.round(row.prediction.confidence * 100)}% sure
          </div>
        )}
      </td>
      <td className="whitespace-nowrap">
        {row.label ? (
          <span>{row.label.verdict === "good" ? "👍" : "👎 corrected"}</span>
        ) : isCorrecting ? (
          <div className="flex flex-col gap-1">
            <select className="rounded border px-1" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Pick a category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              className="rounded border px-1"
              placeholder="Merchant name (optional)"
              value={merchantName}
              onChange={(e) => setMerchantName(e.target.value)}
            />
            <div className="flex gap-2">
              <button
                className="rounded bg-black px-2 text-white disabled:opacity-40 dark:bg-white dark:text-black"
                disabled={!categoryId}
                onClick={() =>
                  onLabel(row, {
                    verdict: "bad",
                    correctedCategoryId: Number(categoryId),
                    merchantName: merchantName || undefined,
                  })
                }
              >
                Save
              </button>
              <button className="text-zinc-500" onClick={() => setIsCorrecting(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            {row.prediction && (
              <button title="Correct" onClick={() => onLabel(row, { verdict: "good" })}>
                👍
              </button>
            )}
            <button className="underline" title={row.prediction ? "Wrong" : "Set category"} onClick={() => setIsCorrecting(true)}>
              {row.prediction ? "👎" : "Set category"}
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}
