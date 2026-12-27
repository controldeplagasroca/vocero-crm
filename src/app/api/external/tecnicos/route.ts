import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { requireOpsKey } from "@/server/ops-auth";

export const dynamic = "force-dynamic";

/** Técnicos activos, para que ROCA OPS los liste. Vocero es la única fuente. */
export async function GET(req: Request) {
  const denied = requireOpsKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");

  const rows = await getDb()
    .select()
    .from(schema.technician)
    .where(
      scoped(schema.technician.organizationId, organizationId, eq(schema.technician.active, true))
    )
    .orderBy(asc(schema.technician.name));
  return Response.json({ tecnicos: rows.map((t) => ({ nombre: t.name, telefono: t.phone })) });
}

const patchSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  activo: z.boolean(),
});

/** Fork ROCA — Baja o regreso de un técnico desde ROCA OPS. No se borra nada. */
export async function PATCH(req: Request) {
  const denied = requireOpsKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  const cambiados = await getDb()
    .update(schema.technician)
    .set({ active: body.data.activo })
    .where(
      scoped(
        schema.technician.organizationId,
        organizationId,
        sql`lower(trim(${schema.technician.name})) = ${body.data.nombre.toLowerCase()}`
      )
    )
    .returning({ id: schema.technician.id });
  if (cambiados.length === 0) return apiError(404, "not_found", "No hay un técnico con ese nombre");
  return Response.json({ ok: true });
}
