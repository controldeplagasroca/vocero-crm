import { asc, eq } from "drizzle-orm";
import { apiError } from "@/lib/api";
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
