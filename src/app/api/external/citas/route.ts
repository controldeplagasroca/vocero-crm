import { inArray } from "drizzle-orm";
import { apiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isCalendarConfigured } from "@/lib/env";
import { listUpcomingEvents } from "@/server/calendar";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { requireOpsKey } from "@/server/ops-auth";

export const dynamic = "force-dynamic";

/**
 * Fork ROCA — Citas con técnico asignado (de 18 h atrás a 14 días adelante), para
 * que el formulario del técnico en ROCA OPS muestre también las que se asignaron
 * aquí o entraron con la ruta del día. GET /api/external/citas → {citas}
 */
export async function GET(req: Request) {
  const denied = requireOpsKey(req);
  if (denied) return denied;
  if (!isCalendarConfigured()) {
    return apiError(503, "not_configured", "El calendario no está configurado");
  }
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");

  const ahora = Date.now();
  const eventos = (
    await listUpcomingEvents({
      timeMin: new Date(ahora - 18 * 3600_000),
      timeMax: new Date(ahora + 14 * 24 * 3600_000),
    })
  ).filter((ev) => ev.kind !== "recordatorio" && ev.technicianIds.length > 0);

  const db = getDb();
  const tecnicos = await db
    .select({ id: schema.technician.id, name: schema.technician.name })
    .from(schema.technician)
    .where(scoped(schema.technician.organizationId, organizationId));
  const nombres = new Map(tecnicos.map((t) => [t.id, t.name]));
  const contactIds = eventos.map((e) => e.contactId).filter((id): id is string => Boolean(id));
  const contactos = contactIds.length
    ? await db
        .select({ id: schema.contact.id, name: schema.contact.name, phone: schema.contact.phone })
        .from(schema.contact)
        .where(scoped(schema.contact.organizationId, organizationId, inArray(schema.contact.id, contactIds)))
    : [];
  const porContacto = new Map(contactos.map((c) => [c.id, c]));

  return Response.json({
    citas: eventos.map((ev) => {
      const contacto = ev.contactId ? porContacto.get(ev.contactId) : undefined;
      return {
        id: ev.id,
        tecnicos: ev.technicianIds.map((id) => nombres.get(id)).filter(Boolean),
        cliente: contacto?.name ?? ev.clientName ?? null,
        // La ruta dictada guarda el teléfono en la descripción («Teléfono: …»).
        telefono: contacto?.phone ?? ev.description?.match(/^Teléfono:\s*(.+)$/m)?.[1]?.trim() ?? null,
        direccion: ev.address,
        cobro: ev.charge,
      };
    }),
  });
}
