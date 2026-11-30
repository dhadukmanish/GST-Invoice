CREATE TABLE IF NOT EXISTS "brokers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"commission_pct" numeric(5, 2) DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "challan_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"challan_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"item_id" uuid,
	"name" text NOT NULL,
	"hsn" text DEFAULT '' NOT NULL,
	"unit" text DEFAULT '' NOT NULL,
	"lot_no" text DEFAULT '' NOT NULL,
	"taka" numeric(14, 3) DEFAULT 0 NOT NULL,
	"qty" numeric(14, 3) DEFAULT 0 NOT NULL,
	"stitches" numeric(14, 0) DEFAULT 0 NOT NULL,
	"rate" numeric(14, 2) DEFAULT 0 NOT NULL,
	"inward_line_id" uuid,
	"wastage" numeric(14, 3) DEFAULT 0 NOT NULL,
	"shortage" numeric(14, 3) DEFAULT 0 NOT NULL,
	"rejection" numeric(14, 3) DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "challans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"type" text NOT NULL,
	"challan_no" text NOT NULL,
	"challan_date" date NOT NULL,
	"customer_id" uuid NOT NULL,
	"customer" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"party_challan_no" text DEFAULT '' NOT NULL,
	"broker_id" uuid,
	"transport" text DEFAULT '' NOT NULL,
	"lr_no" text DEFAULT '' NOT NULL,
	"vehicle_no" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"invoice_id" uuid,
	"status" text DEFAULT 'open' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "credit_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "broker_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "broker_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "broker_commission_pct" numeric(5, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "challan_nos" text DEFAULT '' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "brokers" ADD CONSTRAINT "brokers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "challan_lines" ADD CONSTRAINT "challan_lines_challan_id_challans_id_fk" FOREIGN KEY ("challan_id") REFERENCES "public"."challans"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "challans" ADD CONSTRAINT "challans_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "challans" ADD CONSTRAINT "challans_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "brokers_tenant_idx" ON "brokers" USING btree ("tenant_id","name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "challan_lines_challan_idx" ON "challan_lines" USING btree ("challan_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "challan_lines_inward_idx" ON "challan_lines" USING btree ("inward_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "challans_no_uq" ON "challans" USING btree ("tenant_id","type","challan_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "challans_party_idx" ON "challans" USING btree ("tenant_id","customer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "challans_invoice_idx" ON "challans" USING btree ("invoice_id");