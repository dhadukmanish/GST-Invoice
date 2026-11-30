ALTER TABLE "invoice_lines" ADD COLUMN "stitches" numeric(14, 0) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "stitches" numeric(14, 0) DEFAULT 0 NOT NULL;