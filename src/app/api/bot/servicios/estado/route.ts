import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { ESTADOS_REPORTABLES, registrarEstado } from "@/server/servicios";

export const dynamic = "force-dynamic";

const schemaEstado = z.object({
  eventId: z.string().trim().min(1).max(300),
  estado: z.enum(ESTADOS_REPORTABLES),
  tecnico: z.string().trim().max(120).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

/**
 * Fork ROCA — El técnico reportó por WhatsApp cómo va un servicio («voy en camino»,
 * «llegué», «terminé», «no se pudo») y Nea lo pasa aquí. POST /api/bot/servicios/estado
 * → {estado} con el estado que quedó (no se regresa: un reporte viejo no lo mueve).
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, schemaEstado);
  if (!body.ok) return body.response;
  const estado = await registrarEstado(organizationId, body.data);
  return Response.json({ estado });
}
