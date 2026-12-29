"use client";

import { useEffect, useState } from "react";
import { createAccount, getAccounts, uploadStatement, type Account, type AccountKind, type NeedsConfirmation } from "./api";

interface Props {
  onMessage: (message: string) => void;
  onError: (error: string) => void;
  onImported: () => void;
}

export function UploadPanel({ onMessage, onError, onImported }: Props) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [pending, setPending] = useState<{ file: File; accountId: string; check: NeedsConfirmation } | null>(null);

  useEffect(() => {
    getAccounts()
      .then((result) => {
        setAccounts(result);
        if (result.length === 1) {
          setAccountId(result[0].id);
        }
      })
      .catch((e) => onError(e.message));
  }, [onError]);

  async function upload(file: File, toAccountId: string, confirmation?: { flipAmounts: boolean; columns?: unknown }) {
    setIsUploading(true);
    onMessage("");
    onError("");
    try {
      const result = await uploadStatement(file, toAccountId, confirmation);
      if (result.status === "needs_confirmation") {
        setPending({ file, accountId: toAccountId, check: result });
        return;
      }
      setPending(null);
      onMessage(
        `Imported ${result.insertedRows} new, skipped ${result.duplicateRows} duplicates, ` +
          `rejected ${result.rejectedRows}, categorized ${result.categorized} by rules ` +
          `and ${result.llmCategorized} by the LLM.`
      );
      onError(result.llmError ? `LLM fallback failed: ${result.llmError}` : "");
      onImported();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setIsUploading(false);
    }
  }

  function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      setPending(null);
      upload(file, accountId);
    }
  }

  const canUpload = accountId !== "" && !isUploading;

  return (
    <section className="mb-4 rounded border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          Account
          <select className="rounded border px-1 py-1" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Pick an account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.displayName}
              </option>
            ))}
          </select>
        </label>
        <button className="underline" onClick={() => setIsAdding(!isAdding)}>
          {isAdding ? "Cancel" : "Add account"}
        </button>
        <label
          className={`ml-auto rounded bg-black px-3 py-2 text-white dark:bg-white dark:text-black ${
            canUpload ? "cursor-pointer" : "opacity-40"
          }`}
        >
          {isUploading ? "Importing…" : "Upload statement"}
          <input type="file" accept=".csv,.txt,.tsv,.ofx,.qfx,.qbo" className="hidden" disabled={!canUpload} onChange={handleFile} />
        </label>
      </div>

      {isAdding && (
        <AddAccount
          onError={onError}
          onAdded={(account) => {
            setAccounts([...accounts, account]);
            setAccountId(account.id);
            setIsAdding(false);
          }}
        />
      )}

      {pending && (
        <ConfirmImport
          check={pending.check}
          isUploading={isUploading}
          onCancel={() => setPending(null)}
          onConfirm={(flipAmounts) =>
            upload(pending.file, pending.accountId, { flipAmounts, columns: pending.check.columns })
          }
        />
      )}
    </section>
  );
}

function AddAccount({ onAdded, onError }: { onAdded: (account: Account) => void; onError: (error: string) => void }) {
  const [institution, setInstitution] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [kind, setKind] = useState<AccountKind>("credit_card");

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    try {
      const account = await createAccount({ institution, displayName, kind });
      onError("");
      onAdded(account);
    } catch (e) {
      onError((e as Error).message);
    }
  }

  return (
    <form className="mt-3 flex flex-wrap gap-2" onSubmit={handleSubmit}>
      <input className="rounded border px-1" aria-label="Bank" placeholder="Bank, e.g. Chase" required value={institution} onChange={(e) => setInstitution(e.target.value)} />
      <input className="rounded border px-1" aria-label="Account name" placeholder="Name, e.g. Chase Freedom" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      <select className="rounded border px-1" aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as AccountKind)}>
        <option value="credit_card">Credit card</option>
        <option value="checking">Checking</option>
        <option value="savings">Savings</option>
      </select>
      <button className="rounded bg-black px-2 py-1 text-white dark:bg-white dark:text-black">Save account</button>
    </form>
  );
}

function ConfirmImport({
  check,
  isUploading,
  onConfirm,
  onCancel,
}: {
  check: NeedsConfirmation;
  isUploading: boolean;
  onConfirm: (flipAmounts: boolean) => void;
  onCancel: () => void;
}) {
  return (
    <div className="mt-3 border-t pt-3">
      <p className="font-semibold">Check this before saving</p>
      <ul className="my-1 list-disc pl-5">
        {check.warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
      <table className="my-2">
        <tbody>
          {check.sample.map((t, i) => (
            <tr key={i}>
              <td className="pr-4">{t.transactionDate}</td>
              <td className="pr-4">{t.rawDescription}</td>
              <td className="pr-4 text-right">{(Math.abs(t.amountCents) / 100).toFixed(2)}</td>
              <td>{t.amountCents > 0 ? "money in" : "money out"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mb-2 text-zinc-500">
        {check.parsedRows} transactions, {check.rejectedRows} rows can&apos;t be read.
      </p>
      <div className="flex gap-3">
        <button
          className="rounded bg-black px-2 py-1 text-white disabled:opacity-40 dark:bg-white dark:text-black"
          disabled={isUploading}
          onClick={() => onConfirm(false)}
        >
          Looks right, import
        </button>
        <button className="underline disabled:opacity-40" disabled={isUploading} onClick={() => onConfirm(true)}>
          Swap money in and out, then import
        </button>
        <button className="text-zinc-500" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
