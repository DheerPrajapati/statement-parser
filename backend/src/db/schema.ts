// backend/src/db/schema.ts
import { sql } from "drizzle-orm";
import {
  AnyPgColumn, bigint, check, customType, date, index, integer, jsonb,
  pgTable, real, serial, text, timestamp, unique, uuid,
} from "drizzle-orm/pg-core";

// pgvector has no built-in Drizzle type, so define one
const vector = customType<{ data: number[]; driverData: string; config: { dimensions: number } }>({
  dataType: (config) => `vector(${config.dimensions})`,
  toDriver: (value) => JSON.stringify(value),
  fromDriver: (value) => JSON.parse(value),
});

// Where money lives
export const accounts = pgTable("accounts", {
  id: uuid().primaryKey().defaultRandom(),
  institution: text().notNull(),          // 'capital_one'
  kind: text().notNull(),                 // 'credit_card' | 'checking' | 'savings'
  last4: text(),
  displayName: text("display_name").notNull(),
});

// One row per uploaded file
export const imports = pgTable("imports", {
  id: uuid().primaryKey().defaultRandom(),
  fileSha256: text("file_sha256").notNull().unique(),   // rejects re-uploading the same file
  filename: text().notNull(),
  format: text().notNull(),               // 'capital_one_card_csv' | 'ofx' | ...
  rowCount: integer("row_count").notNull(),
  rejectedRows: jsonb("rejected_rows").notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const categories = pgTable("categories", {
  id: serial().primaryKey(),
  name: text().notNull().unique(),        // 'Groceries', 'Dining', ...
  parentId: integer("parent_id").references((): AnyPgColumn => categories.id),
});

export const merchants = pgTable("merchants", {
  id: serial().primaryKey(),
  canonicalName: text("canonical_name").notNull().unique(),   // "Trader Joe's"
  defaultCategoryId: integer("default_category_id").references(() => categories.id),
});

// Learned from corrections: cleaned description -> merchant
export const merchantAliases = pgTable("merchant_aliases", {
  pattern: text().primaryKey(),           // normalized string, e.g. 'trader joe s'
  merchantId: integer("merchant_id").notNull().references(() => merchants.id),
  source: text().notNull(),               // 'seed' | 'user_correction'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const transactions = pgTable(
  "transactions",
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid("account_id").notNull().references(() => accounts.id),
    importId: uuid("import_id").notNull().references(() => imports.id),
    transactionDate: date("transaction_date").notNull(),
    postedDate: date("posted_date"),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),   // negative = money out
    rawDescription: text("raw_description").notNull(),
    cleanedDescription: text("cleaned_description").notNull(),
    merchantId: integer("merchant_id").references(() => merchants.id),
    bankCategory: text("bank_category"),  // Capital One's own label, a hint only
    externalId: text("external_id"),      // OFX FITID when present
    dedupKey: text("dedup_key").notNull(),
    duplicateOf: uuid("duplicate_of").references((): AnyPgColumn => transactions.id),
    raw: jsonb().notNull(),               // original row, for audit and replay
  },
  (t) => [
    unique("transactions_account_external_unique").on(t.accountId, t.externalId),
    index("transactions_account_amount_posted_idx").on(t.accountId, t.amountCents, t.postedDate),
  ]
);

// Every guess the system makes, including which layer made it
export const predictions = pgTable(
  "predictions",
  {
    id: uuid().primaryKey().defaultRandom(),
    transactionId: uuid("transaction_id").notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    categoryId: integer("category_id").notNull().references(() => categories.id),
    confidence: real().notNull(),
    source: text().notNull(),             // 'rule' | 'knn' | 'llm' | 'classifier'
    modelVersion: text("model_version"),  // e.g. 'qwen3.5:9b@prompt-v3'
    rationale: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("predictions_confidence_range", sql`${t.confidence} between 0 and 1`)]
);

// Your feedback: the training data
export const labels = pgTable(
  "labels",
  {
    id: uuid().primaryKey().defaultRandom(),
    transactionId: uuid("transaction_id").notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    predictionId: uuid("prediction_id").references(() => predictions.id),
    verdict: text().notNull(),            // 'good' | 'bad'
    field: text().notNull().default("category"),   // 'category' | 'merchant' | 'duplicate'
    correctedCategoryId: integer("corrected_category_id").references(() => categories.id),
    correctedMerchantId: integer("corrected_merchant_id").references(() => merchants.id),
    note: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("labels_verdict_values", sql`${t.verdict} in ('good', 'bad')`)]
);

// Embeddings of labeled descriptions for nearest-neighbor lookup (pgvector)
export const labelEmbeddings = pgTable("label_embeddings", {
  transactionId: uuid("transaction_id").primaryKey()
    .references(() => transactions.id, { onDelete: "cascade" }),
  embedding: vector("embedding", { dimensions: 768 }).notNull(),   // nomic-embed-text size
});

// One row per evaluation run, to chart accuracy over time
export const evalRuns = pgTable("eval_runs", {
  id: serial().primaryKey(),
  modelVersion: text("model_version").notNull(),
  nExamples: integer("n_examples").notNull(),
  accuracy: real().notNull(),
  macroF1: real("macro_f1"),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
});