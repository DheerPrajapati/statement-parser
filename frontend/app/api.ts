export interface Category {
  id: number;
  name: string;
}

export interface ReviewRow {
  id: string;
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

export function uploadStatement(file: File) {
  const form = new FormData();
  form.append("file", file);
  return request<{
    insertedRows: number;
    duplicateRows: number;
    rejectedRows: number;
    categorized: number;
    llmCategorized: number;
    llmError: string | null;
  }>(
    "/api/imports",
    { method: "POST", body: form }
  );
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