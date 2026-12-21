import { eq } from "drizzle-orm";
import { withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { businessTimezone } from "@/server/analytics/period";
import { mapaDeTecnicos } from "@/server/gps";

export const dynamic = "force-dynamic";

/** Fork ROCA — Última ubicación de cada técnico, para el mapa de Servicios. GET /api/gps */
export const GET = withAuth(async (session) => {
  const tecnicos = await getDb()
    .select({ name: schema.technician.name })
    .from(schema.technician)
    .where(
      scoped(
        schema.technician.organizationId,
        session.organizationId,
        eq(schema.technician.active, true),
      ),
    );
  const zona = await businessTimezone(session.organizationId);
  return Response.json(await mapaDeTecnicos(zona, tecnicos));
});
