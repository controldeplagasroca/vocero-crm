import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { isCalendarConfigured } from "@/lib/env";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { crearRecordatorio } from "@/server/recordatorio-agenda";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  key: z.string().trim().min(1).max(200),
  titulo: z.string().trim().min(1).max(160),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hora: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

/** Fork ROCA — El dueño anota un recordatorio o actividad desde su WhatsApp. */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  if (!isCalendarConfigured()) {
    return apiError(503, "not_configured", "El calendario no está configurado");
  }
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;

  const { key, ...datos } = body.data;
  const creado = await crearRecordatorio(organizationId, { clave: `dueno:${key}`, ...datos });
  if (!creado) return apiError(422, "fecha_invalida", "La fecha no es válida");
  return Response.json({ ok: true });
}
