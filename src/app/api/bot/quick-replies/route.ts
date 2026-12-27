import { eq } from "drizzle-orm";
import { apiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";

export const dynamic = "force-dynamic";

/**
 * Fork ROCA — El texto de una respuesta rápida, para que Nea lo mande tal cual
 * (p. ej. `transferencia`, con los datos que el dueño edita en Ajustes).
 * GET /api/bot/quick-replies?atajo=
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");

  const atajo = (new URL(req.url).searchParams.get("atajo") ?? "").trim().toLowerCase();
  if (!atajo) return apiError(422, "invalid", "Falta atajo");

  const [fila] = await getDb()
    .select({ texto: schema.quickReply.texto })
    .from(schema.quickReply)
    .where(
      scoped(schema.quickReply.organizationId, organizationId, eq(schema.quickReply.atajo, atajo))
    )
    .limit(1);
  if (!fila) return apiError(404, "not_found", "No existe esa respuesta rápida");
  return Response.json({ texto: fila.texto });
}
