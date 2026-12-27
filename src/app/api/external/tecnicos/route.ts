import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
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
  activo: z.boolean().optional(),
  telefono: z.string().trim().max(30).optional(),
});

/** Fork ROCA — Baja, regreso o WhatsApp de un técnico desde ROCA OPS. No se borra nada. */
export async function PATCH(req: Request) {
  const denied = requireOpsKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  const { activo, telefono } = body.data;
  if (activo === undefined && telefono === undefined) {
    return apiError(422, "invalid_body", "Nada que actualizar");
  }
  const cambiados = await getDb()
    .update(schema.technician)
    .set({
      ...(activo === undefined ? {} : { active: activo }),
      ...(telefono === undefined ? {} : { phone: telefono || null }),
    })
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

const createSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  telefono: z.string().trim().max(30).optional(),
});

/** Fork ROCA — Alta de un técnico desde ROCA OPS. Si el nombre ya existe, 409. */
export async function POST(req: Request) {
  const denied = requireOpsKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;

  const db = getDb();
  const [existe] = await db
    .select({ id: schema.technician.id })
    .from(schema.technician)
    .where(
      scoped(
        schema.technician.organizationId,
        organizationId,
        sql`lower(trim(${schema.technician.name})) = ${body.data.nombre.toLowerCase()}`
      )
    )
    .limit(1);
  if (existe) return apiError(409, "ya_existe", "Ya hay un técnico con ese nombre");
  await db.insert(schema.technician).values({
    id: newId("technician"),
    organizationId,
    name: body.data.nombre,
    phone: body.data.telefono || null,
  });
  return Response.json({ ok: true }, { status: 201 });
}
