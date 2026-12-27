import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { isCalendarConfigured } from "@/lib/env";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { requireOpsKey } from "@/server/ops-auth";
import { crearRecordatorio } from "@/server/recordatorio-agenda";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  /** Id del reporte en OPS: repetir la llamada no duplica el recordatorio. */
  id: z.string().trim().min(1).max(100),
  titulo: z.string().trim().min(1).max(160),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nota: z.string().trim().max(1000).optional(),
});

/**
 * Fork ROCA — ROCA OPS deja un recordatorio en el Agendamiento (segunda visita o
 * contacto para mantenimiento). Es un evento «recordatorio»: no ocupa horario,
 * no sale en Servicios y no le escribe a nadie. POST /api/external/recordatorios
 */
export async function POST(req: Request) {
  const denied = requireOpsKey(req);
  if (denied) return denied;
  if (!isCalendarConfigured()) {
    return apiError(503, "not_configured", "El calendario no está configurado");
  }
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");

  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  const { id, titulo, fecha, nota } = body.data;

  const creado = await crearRecordatorio(organizationId, {
    clave: `ops-recordatorio:${id}`,
    titulo,
    fecha,
    nota,
  });
  if (!creado) return apiError(422, "fecha_invalida", "La fecha no es válida");
  return Response.json({ ok: true });
}
