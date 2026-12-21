/**
 * Fork ROCA — Trabajo → Servicios: cómo va cada servicio del día.
 *
 * La cita vive en Google Calendar (`server/calendar.ts`); su estado, en la tabla
 * `service_status`. Lo reporta el técnico por WhatsApp y Nea lo pasa por
 * POST /api/bot/servicios/estado; desde la pantalla también se marca a mano.
 * Sin fila, un servicio está «programado». Los estados no se regresan solos
 * (`registrarEstado`), salvo que alguien lo corrija a mano.
 */
import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { addDaysISO, todayInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { listUpcomingEvents, type CalendarEvent } from "@/server/calendar";

export const ESTADOS_REPORTABLES = ["en_ruta", "en_curso", "completado", "no_realizado"] as const;
export type EstadoReportable = (typeof ESTADOS_REPORTABLES)[number];
export type EstadoServicio = "programado" | EstadoReportable;

const ORDEN: Record<EstadoServicio, number> = {
  programado: 0,
  en_ruta: 1,
  en_curso: 2,
  completado: 3,
  no_realizado: 3,
};

export type FilaEstado = {
  eventId: string;
  status: EstadoReportable;
  technicianName: string | null;
  enRutaAt: Date | null;
  llegadaAt: Date | null;
  terminadoAt: Date | null;
  lat: number | null;
  lng: number | null;
  updatedAt: Date;
};

export type ServicioDto = {
  id: string;
  titulo: string;
  inicio: string;
  fin: string;
  cliente: string | null;
  direccion: string | null;
  cobro: string | null;
  tecnicos: string[];
  estado: EstadoServicio;
  /** Minutos de retraso: no ha llegado y ya pasó la hora de la cita. */
  retrasoMin: number | null;
  enRutaEn: string | null;
  llegadaEn: string | null;
  terminadoEn: string | null;
  ubicacion: { lat: number; lng: number } | null;
};

export type TableroDto = {
  fecha: string;
  zona: string;
  resumen: Record<EstadoServicio | "total", number> & { completitud: number | null };
  servicios: ServicioDto[];
};

/** Arma el tablero del día con las citas, sus estados y los nombres. Puro: se prueba solo. */
export function armarTablero(opts: {
  fecha: string;
  zona: string;
  eventos: CalendarEvent[];
  estados: FilaEstado[];
  tecnicos: { id: string; name: string }[];
  contactos: Map<string, string>;
  ahora: Date;
}): TableroDto {
  const porEvento = new Map(opts.estados.map((e) => [e.eventId, e]));
  const nombreTecnico = new Map(opts.tecnicos.map((t) => [t.id, t.name]));
  const servicios = opts.eventos
    .filter((ev) => ev.kind !== "recordatorio")
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((ev): ServicioDto => {
      const fila = porEvento.get(ev.id);
      const estado: EstadoServicio = fila?.status ?? "programado";
      const sinLlegar = estado === "programado" || estado === "en_ruta";
      const tarde = Math.floor((opts.ahora.getTime() - Date.parse(ev.start)) / 60_000);
      return {
        id: ev.id,
        titulo: ev.title,
        inicio: ev.start,
        fin: ev.end,
        cliente: (ev.contactId ? opts.contactos.get(ev.contactId) : null) ?? ev.clientName ?? null,
        direccion: ev.address,
        cobro: ev.charge,
        tecnicos: ev.technicianIds
          .map((id) => nombreTecnico.get(id))
          .filter((n): n is string => Boolean(n)),
        estado,
        retrasoMin: sinLlegar && tarde > 0 ? tarde : null,
        enRutaEn: fila?.enRutaAt?.toISOString() ?? null,
        llegadaEn: fila?.llegadaAt?.toISOString() ?? null,
        terminadoEn: fila?.terminadoAt?.toISOString() ?? null,
        ubicacion: fila && fila.lat != null && fila.lng != null ? { lat: fila.lat, lng: fila.lng } : null,
      };
    });
  const contar = (e: EstadoServicio) => servicios.filter((s) => s.estado === e).length;
  const total = servicios.length;
  const completado = contar("completado");
  const noRealizado = contar("no_realizado");
  const cerrados = completado + noRealizado;
  return {
    fecha: opts.fecha,
    zona: opts.zona,
    resumen: {
      total,
      programado: contar("programado"),
      en_ruta: contar("en_ruta"),
      en_curso: contar("en_curso"),
      completado,
      no_realizado: noRealizado,
      // De los que ya se cerraron, cuántos se hicieron.
      completitud: cerrados ? Math.round((completado / cerrados) * 100) : null,
    },
    servicios,
  };
}

/** Qué cambia en la fila al pasar a `nuevo`. null = no se mueve (iría para atrás). */
export function siguienteFila(
  actual: Pick<FilaEstado, "status" | "enRutaAt" | "llegadaAt" | "terminadoAt" | "lat" | "lng"> | null,
  nuevo: EstadoReportable,
  ahora: Date,
  opts: { manual?: boolean; lat?: number; lng?: number } = {}
): Pick<FilaEstado, "status" | "enRutaAt" | "llegadaAt" | "terminadoAt" | "lat" | "lng"> | null {
  if (actual && !opts.manual && ORDEN[nuevo] < ORDEN[actual.status]) return null;
  if (actual && !opts.manual && ORDEN[nuevo] === 3 && ORDEN[actual.status] === 3 && nuevo !== actual.status) {
    return null; // completado y no realizado son finales
  }
  const llega = nuevo === "en_curso" || ORDEN[nuevo] === 3;
  return {
    status: nuevo,
    enRutaAt: actual?.enRutaAt ?? (nuevo === "en_ruta" ? ahora : null),
    llegadaAt: actual?.llegadaAt ?? (nuevo === "en_curso" ? ahora : null),
    terminadoAt: actual?.terminadoAt ?? (ORDEN[nuevo] === 3 ? ahora : null),
    lat: actual?.lat ?? (llega && opts.lat != null ? opts.lat : null),
    lng: actual?.lng ?? (llega && opts.lng != null ? opts.lng : null),
  };
}

export async function registrarEstado(
  organizationId: string,
  datos: {
    eventId: string;
    estado: EstadoReportable | "programado";
    tecnico?: string;
    lat?: number;
    lng?: number;
    manual?: boolean;
  }
): Promise<EstadoServicio> {
  const db = getDb();
  const [actual] = await db
    .select()
    .from(schema.serviceStatus)
    .where(scoped(schema.serviceStatus.organizationId, organizationId, eq(schema.serviceStatus.eventId, datos.eventId)))
    .limit(1);
  // A mano se puede regresar a «programado»: se borra la fila.
  if (datos.estado === "programado") {
    if (datos.manual && actual) {
      await db.delete(schema.serviceStatus).where(eq(schema.serviceStatus.id, actual.id));
    }
    return actual && !datos.manual ? actual.status : "programado";
  }
  const ahora = new Date();
  const fila = siguienteFila(actual ?? null, datos.estado, ahora, datos);
  if (!fila) return actual!.status;
  if (actual) {
    await db
      .update(schema.serviceStatus)
      .set({ ...fila, technicianName: datos.tecnico ?? actual.technicianName, updatedAt: ahora })
      .where(eq(schema.serviceStatus.id, actual.id));
  } else {
    await db
      .insert(schema.serviceStatus)
      .values({
        id: newId("serviceStatus"),
        organizationId,
        eventId: datos.eventId,
        technicianName: datos.tecnico ?? null,
        updatedAt: ahora,
        ...fila,
      })
      .onConflictDoNothing();
  }
  return fila.status;
}

/** El tablero de un día (`YYYY-MM-DD` en la zona del negocio; sin fecha, hoy). */
export async function tableroDelDia(organizationId: string, fecha?: string | null): Promise<TableroDto> {
  const zona = await businessTimezone(organizationId);
  const ahora = new Date();
  const dia = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : todayInTz(ahora, zona);
  const desde = zonedWallClockToUtc(dia, "00:00", zona);
  const hasta = zonedWallClockToUtc(addDaysISO(dia, 1), "00:00", zona);
  if (!desde || !hasta) throw new Error("fecha inválida");
  const eventos = await listUpcomingEvents({ timeMin: desde, timeMax: hasta });
  const db = getDb();
  const estados = eventos.length
    ? await db
        .select()
        .from(schema.serviceStatus)
        .where(
          scoped(
            schema.serviceStatus.organizationId,
            organizationId,
            inArray(
              schema.serviceStatus.eventId,
              eventos.map((e) => e.id)
            )
          )
        )
    : [];
  const tecnicos = await db
    .select({ id: schema.technician.id, name: schema.technician.name })
    .from(schema.technician)
    .where(scoped(schema.technician.organizationId, organizationId));
  const contactos = await db
    .select({ id: schema.contact.id, name: schema.contact.name })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, organizationId));
  return armarTablero({
    fecha: dia,
    zona,
    eventos,
    estados,
    tecnicos,
    contactos: new Map(contactos.map((c) => [c.id, c.name ?? ""])),
    ahora,
  });
}
