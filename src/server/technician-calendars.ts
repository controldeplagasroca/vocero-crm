import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  borrarCalendario,
  compartirCalendario,
  correoQueVeTecnicos,
  crearCalendarioCompartido,
  reconciliarCalendario,
  type CalendarEvent,
  type EventoEspejo,
} from "@/server/calendar";

/**
 * Cada técnico con correo tiene un calendario de Google propio, compartido con
 * él en solo lectura, y también con el dueño del calendario del negocio para
 * que lo vea junto al suyo. Es un ESPEJO: la agenda del negocio sigue siendo la única
 * fuente, y esto la copia — así alta, reagenda, cancelación y reasignación se
 * reflejan sin importar quién las hizo (Agenda, Nea u OPS).
 */

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

export function eventosEspejo(
  events: CalendarEvent[],
  technicianId: string,
  nombreDeContacto: Map<string, string> = new Map()
): EventoEspejo[] {
  return events
    .filter((ev) => ev.technicianIds.includes(technicianId))
    .map((ev) => {
      const cliente =
        (ev.contactId ? nombreDeContacto.get(ev.contactId) : null) ?? ev.clientName ?? null;
      const base = {
        summary: ev.title,
        description: [
          cliente ? `Cliente: ${cliente}` : null,
          ev.charge ? `Cobro al cliente: ${ev.charge}` : null,
          ev.address ? `Dirección: ${ev.address}` : null,
        ]
          .filter(Boolean)
          .join("\n"),
        location: ev.address ?? "",
        start: ev.start,
        end: ev.end,
      };
      return { id: sha1(`vocero:${ev.id}`), ...base, hash: sha1(JSON.stringify(base)) };
    });
}

let enCurso = false;
/** Calendarios ya compartidos con el dueño en este proceso: se comparte una
 * vez por arranque, también los que se crearon antes de este cambio. */
const vistosPorDueno = new Set<string>();
/** Un alta que falló (correo inválido, permiso) no se reintenta antes de 1 h. */
const fallos = new Map<string, number>();

export async function sincronizarCalendariosDeTecnicos(
  organizationId: string,
  events: CalendarEvent[],
  nombreDeContacto: Map<string, string>,
  timeMin: Date,
  timeMax: Date
): Promise<void> {
  if (enCurso) return;
  enCurso = true;
  try {
    const db = getDb();
    const tecnicos = await db
      .select()
      .from(schema.technician)
      .where(scoped(schema.technician.organizationId, organizationId));
    for (const t of tecnicos) {
      try {
        let calId = t.calendarId;
        if (!calId) {
          if (!t.active || !t.email || Date.now() - (fallos.get(t.id) ?? 0) < 3_600_000) continue;
          calId = await crearCalendarioCompartido(`Servicios ROCA · ${t.name}`, t.email);
          await db
            .update(schema.technician)
            .set({ calendarId: calId })
            .where(eq(schema.technician.id, t.id));
        }
        const dueno = correoQueVeTecnicos();
        if (dueno && dueno !== t.email?.toLowerCase() && !vistosPorDueno.has(calId)) {
          await compartirCalendario(calId, dueno);
          vistosPorDueno.add(calId);
        }
        const deseados = t.active ? eventosEspejo(events, t.id, nombreDeContacto) : [];
        await reconciliarCalendario(calId, deseados, timeMin, timeMax);
      } catch (err) {
        fallos.set(t.id, Date.now());
        console.error(`[calendarios] técnico ${t.id}:`, (err as Error).message);
      }
    }
  } finally {
    enCurso = false;
  }
}

/** Al cambiar o quitar el correo se borra el calendario anterior: la persona
 * del correo viejo deja de ver clientes y direcciones. */
export async function soltarCalendarioSiCambiaCorreo(
  organizationId: string,
  technicianId: string,
  email: string | null
): Promise<void> {
  const db = getDb();
  const donde = and(
    eq(schema.technician.id, technicianId),
    eq(schema.technician.organizationId, organizationId)
  );
  const [t] = await db.select().from(schema.technician).where(donde);
  if (!t?.calendarId || t.email === email) return;
  await borrarCalendario(t.calendarId);
  fallos.delete(technicianId);
  await db.update(schema.technician).set({ calendarId: null }).where(donde);
}
