import { apiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isCalendarConfigured } from "@/lib/env";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { listUpcomingEvents } from "@/server/calendar";
import { sincronizarCalendariosDeTecnicos } from "@/server/technician-calendars";

export const dynamic = "force-dynamic";

const DIAS = 14;
/** Los calendarios de los técnicos se copian con más anticipación. */
const DIAS_CALENDARIO = 60;
const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Citas próximas con técnico asignado, para que Nea le mande la confirmación y
 * el recordatorio. GET /api/bot/citas-tecnicos → {citas}. La agenda es la única
 * fuente: una cita cancelada o reasignada simplemente deja de salir aquí.
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  if (!isCalendarConfigured()) {
    return apiError(503, "not_configured", "El calendario no está configurado");
  }
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");

  const now = new Date();
  const events = await listUpcomingEvents({
    timeMin: now,
    timeMax: new Date(now.getTime() + DIAS_CALENDARIO * DIA_MS),
  });
  const db = getDb();
  const tecnicos = await db
    .select()
    .from(schema.technician)
    .where(scoped(schema.technician.organizationId, organizationId));
  const contactos = await db
    .select({ id: schema.contact.id, name: schema.contact.name })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId));
  const nombreDe = new Map(contactos.map((c) => [c.id, c.name]));

  // Nea pide esta ruta cada 2 minutos: de paso se ponen al día los calendarios
  // de los técnicos, sin hacerla esperar.
  void sincronizarCalendariosDeTecnicos(
    organizationId,
    events,
    nombreDe,
    now,
    new Date(now.getTime() + DIAS_CALENDARIO * DIA_MS)
  ).catch((err) => console.error("[calendarios]", (err as Error).message));

  const limite = now.getTime() + DIAS * DIA_MS;
  const citas = events
    .filter((ev) => new Date(ev.start) > now && new Date(ev.start).getTime() < limite)
    .map((ev) => ({
      id: ev.id,
      start: ev.start,
      service: ev.title,
      client: (ev.contactId ? nombreDe.get(ev.contactId) : null) ?? ev.clientName ?? null,
      address: ev.address,
      charge: ev.charge || null,
      technicians: tecnicos
        .filter((t) => t.active && t.phone && ev.technicianIds.includes(t.id))
        .map((t) => ({ name: t.name, phone: t.phone })),
    }))
    .filter((c) => c.technicians.length > 0);

  return Response.json({ citas });
}
