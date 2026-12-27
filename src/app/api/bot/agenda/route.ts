import { apiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isCalendarConfigured } from "@/lib/env";
import { zonedWallClockToUtc } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { listUpcomingEvents } from "@/server/calendar";

export const dynamic = "force-dynamic";

const DIA_MS = 24 * 3600_000;

/**
 * Fork ROCA — La agenda de unos días para el asistente del dueño (citas y
 * recordatorios). GET /api/bot/agenda?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  if (!isCalendarConfigured()) {
    return apiError(503, "not_configured", "El calendario no está configurado");
  }
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");

  const params = new URL(req.url).searchParams;
  const desde = params.get("desde") ?? "";
  const hasta = params.get("hasta") || desde;
  const zona = await businessTimezone(organizationId);
  const inicio = zonedWallClockToUtc(desde, "00:00", zona);
  const ultimo = zonedWallClockToUtc(hasta, "00:00", zona);
  if (!inicio || !ultimo || ultimo < inicio || ultimo.getTime() - inicio.getTime() > 62 * DIA_MS) {
    return apiError(422, "fechas_invalidas", "Indica desde y hasta (máximo 62 días)");
  }

  const eventos = await listUpcomingEvents({ timeMin: inicio, timeMax: new Date(ultimo.getTime() + DIA_MS) });
  const db = getDb();
  const tecnicos = await db
    .select({ id: schema.technician.id, name: schema.technician.name })
    .from(schema.technician)
    .where(scoped(schema.technician.organizationId, organizationId));
  const contactos = await db
    .select({ id: schema.contact.id, name: schema.contact.name })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId));
  const tecnicoDe = new Map(tecnicos.map((t) => [t.id, t.name]));
  const contactoDe = new Map(contactos.map((c) => [c.id, c.name]));
  const hora = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zona,
    dateStyle: "short",
    timeStyle: "short",
  });

  return Response.json({
    eventos: eventos.map((ev) => ({
      inicio: hora.format(new Date(ev.start)),
      tipo: ev.kind === "recordatorio" ? "recordatorio" : "cita",
      titulo: ev.title,
      cliente: (ev.contactId ? contactoDe.get(ev.contactId) : null) ?? ev.clientName ?? null,
      direccion: ev.address,
      cobro: ev.charge,
      tecnicos: ev.technicianIds.map((id) => tecnicoDe.get(id)).filter(Boolean),
    })),
  });
}
