CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"institution" text NOT NULL,
	"kind" text NOT NULL,
	"last4" text,
	"display_name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL UNIQUE,
	"parent_id" integer
);
--> statement-breakpoint
CREATE TABLE "eval_runs" (
	"id" serial PRIMARY KEY,
	"model_version" text NOT NULL,
	"n_examples" integer NOT NULL,
	"accuracy" real NOT NULL,
	"macro_f1" real,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"file_sha256" text NOT NULL UNIQUE,
	"filename" text NOT NULL,
	"format" text NOT NULL,
	"row_count" integer NOT NULL,
	"rejected_rows" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "label_embeddings" (
	"transaction_id" uuid PRIMARY KEY,
	"embedding" vector(768) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "labels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"transaction_id" uuid NOT NULL,
	"prediction_id" uuid,
	"verdict" text NOT NULL,
	"field" text DEFAULT 'category' NOT NULL,
	"corrected_category_id" integer,
	"corrected_merchant_id" integer,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "labels_verdict_values" CHECK ("verdict" in ('good', 'bad'))
);
--> statement-breakpoint
CREATE TABLE "merchant_aliases" (
	"pattern" text PRIMARY KEY,
	"merchant_id" integer NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "merchants" (
	"id" serial PRIMARY KEY,
	"canonical_name" text NOT NULL UNIQUE,
	"default_category_id" integer
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"transaction_id" uuid NOT NULL,
	"category_id" integer NOT NULL,
	"confidence" real NOT NULL,
	"source" text NOT NULL,
	"model_version" text,
	"rationale" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "predictions_confidence_range" CHECK ("confidence" between 0 and 1)
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"account_id" uuid NOT NULL,
	"import_id" uuid NOT NULL,
	"transaction_date" date NOT NULL,
	"posted_date" date,
	"amount_cents" bigint NOT NULL,
	"raw_description" text NOT NULL,
	"cleaned_description" text NOT NULL,
	"merchant_id" integer,
	"bank_category" text,
	"external_id" text,
	"dedup_key" text NOT NULL,
	"duplicate_of" uuid,
	"raw" jsonb NOT NULL,
	CONSTRAINT "transactions_account_external_unique" UNIQUE("account_id","external_id")
);
--> statement-breakpoint
CREATE INDEX "transactions_account_amount_posted_idx" ON "transactions" ("account_id","amount_cents","posted_date");--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id");--> statement-breakpoint
ALTER TABLE "label_embeddings" ADD CONSTRAINT "label_embeddings_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "labels" ADD CONSTRAINT "labels_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "labels" ADD CONSTRAINT "labels_prediction_id_predictions_id_fkey" FOREIGN KEY ("prediction_id") REFERENCES "predictions"("id");--> statement-breakpoint
ALTER TABLE "labels" ADD CONSTRAINT "labels_corrected_category_id_categories_id_fkey" FOREIGN KEY ("corrected_category_id") REFERENCES "categories"("id");--> statement-breakpoint
ALTER TABLE "labels" ADD CONSTRAINT "labels_corrected_merchant_id_merchants_id_fkey" FOREIGN KEY ("corrected_merchant_id") REFERENCES "merchants"("id");--> statement-breakpoint
ALTER TABLE "merchant_aliases" ADD CONSTRAINT "merchant_aliases_merchant_id_merchants_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id");--> statement-breakpoint
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_default_category_id_categories_id_fkey" FOREIGN KEY ("default_category_id") REFERENCES "categories"("id");--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_import_id_imports_id_fkey" FOREIGN KEY ("import_id") REFERENCES "imports"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_merchant_id_merchants_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_duplicate_of_transactions_id_fkey" FOREIGN KEY ("duplicate_of") REFERENCES "transactions"("id");