import { createHash } from "node:crypto";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { isCalendarConfigured } from "@/lib/env";
import { zonedWallClockToUtc } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { createEvent } from "@/server/calendar";
import { requireOpsKey } from "@/server/ops-auth";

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

  const zona = await businessTimezone(organizationId);
  const start = zonedWallClockToUtc(fecha, "10:00", zona);
  if (!start) return apiError(422, "fecha_invalida", "La fecha no es válida");

  try {
    await createEvent({
      // Google pide ids en base32hex: un hash hexadecimal cumple.
      id: createHash("sha256").update(`ops-recordatorio:${id}`).digest("hex").slice(0, 40),
      title: titulo,
      description: nota,
      start,
      end: new Date(start.getTime() + 30 * 60_000),
      kind: "recordatorio",
    });
  } catch (err) {
    // 409: ya existe con ese id (reintento).
    if ((err as { code?: number }).code !== 409) throw err;
  }
  return Response.json({ ok: true });
}
