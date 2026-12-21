-- Fork ROCA: estado de cada servicio del día (Trabajo → Servicios). Idempotente.
CREATE TABLE IF NOT EXISTS "service_status" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"event_id" text NOT NULL,
	"status" text NOT NULL,
	"technician_name" text,
	"en_ruta_at" timestamp,
	"llegada_at" timestamp,
	"terminado_at" timestamp,
	"lat" double precision,
	"lng" double precision,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_status" ADD CONSTRAINT "service_status_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "service_status_org_event_uq" ON "service_status" USING btree ("organization_id","event_id");
