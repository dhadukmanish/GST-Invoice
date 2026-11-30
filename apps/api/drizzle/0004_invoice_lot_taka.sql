ALTER TABLE "invoice_lines" ADD COLUMN "lot_no" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "taka" numeric(14, 3) DEFAULT 0 NOT NULL;