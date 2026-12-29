export interface Category {
  id: number;
  name: string;
}

export type AccountKind = "credit_card" | "checking" | "savings";

export interface Account {
  id: string;
  displayName: string;
  kind: AccountKind;
}

export interface ReviewRow {
  id: string;
  accountName: string;
  transactionDate: string;
  amountCents: number;
  rawDescription: string;
  cleanedDescription: string;
  bankCategory: string | null;
  merchantName: string | null;
  prediction: { id: string; categoryId: number; categoryName: string; confidence: number; source: string } | null;
  label: { verdict: string; correctedCategoryId: number | null } | null;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.error ?? `Request failed with status ${response.status}`);
  }
  return body;
}

export function getCategories() {
  return request<Category[]>("/api/categories");
}

export function getTransactions(showAll: boolean) {
  return request<ReviewRow[]>(`/api/transactions?status=${showAll ? "all" : "needs_review"}`);
}

export function getAccounts() {
  return request<Account[]>("/api/accounts");
}

export function createAccount(account: { institution: string; displayName: string; kind: AccountKind }) {
  return request<Account>("/api/accounts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(account),
  });
}

export interface Imported {
  status: "imported";
  insertedRows: number;
  duplicateRows: number;
  rejectedRows: number;
  categorized: number;
  llmCategorized: number;
  llmError: string | null;
}

export interface NeedsConfirmation {
  status: "needs_confirmation";
  warnings: string[];
  parsedRows: number;
  rejectedRows: number;
  sample: { transactionDate: string; amountCents: number; rawDescription: string }[];
  columns?: unknown;
}

export function uploadStatement(
  file: File,
  accountId: string,
  confirmation?: { flipAmounts: boolean; columns?: unknown }
) {
  const form = new FormData();
  form.append("file", file);
  form.append("accountId", accountId);
  if (confirmation) {
    form.append("confirmed", "true");
    form.append("flipAmounts", String(confirmation.flipAmounts));
    if (confirmation.columns) {
      form.append("columns", JSON.stringify(confirmation.columns));
    }
  }
  return request<Imported | NeedsConfirmation>("/api/imports", { method: "POST", body: form });
}

export function sendLabel(
  transactionId: string,
  label: { verdict: "good" | "bad"; correctedCategoryId?: number; merchantName?: string }
) {
  return request<{ ok: true }>(`/api/transactions/${transactionId}/labels`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(label),
  });
}