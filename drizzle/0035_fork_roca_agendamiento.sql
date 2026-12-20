-- Fork ROCA: recordatorios y técnicos. Idempotente a propósito: la base de producción de
-- ROCA ya tiene estas tablas (venían de las migraciones 0008-0010 del fork, que se retiraron).
CREATE TABLE IF NOT EXISTS "reminder_log" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"roca_client_id" text NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL,
	"sent_by" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "technician" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"calendar_id" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "technician" ADD CONSTRAINT "technician_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reminder_log_client_idx" ON "reminder_log" USING btree ("organization_id","roca_client_id","sent_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "technician_org_active_idx" ON "technician" USING btree ("organization_id","active");