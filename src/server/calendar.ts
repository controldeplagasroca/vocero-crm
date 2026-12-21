import { google } from "googleapis";
import { getEnv, isCalendarConfigured } from "@/lib/env";
import { descripcionConTecnico, tituloConTecnico } from "@/lib/technician-label";

/**
 * Agendamiento: lee y escribe sobre el MISMO Google Calendar que ya usa Nea
 * (nea-agent/app/gcal.py), con la misma cuenta de servicio. A propósito no
 * hay una tabla de citas propia en la BD de este CRM: vocero-crm deja el
 * motor de agendamiento fuera de alcance (ver su propio README/issue #8) —
 * el estado de qué huecos existen pertenece al calendario compartido, no a
 * un segundo origen de verdad que podría desincronizarse de lo que Nea ya
 * agendó.
 */

export type EventKind = "cita" | "recordatorio";

export type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  start: string; // ISO 8601
  end: string; // ISO 8601
  createdByNea: boolean;
  /** Dirección del servicio — visible para el/los técnico(s) asignados. */
  address: string | null;
  /** Contacto de Vocero vinculado a esta cita, si se ligó al agendarla. */
  contactId: string | null;
  /** Técnicos asignados (ids de la tabla `technician`), 0 o más. */
  technicianIds: string[];
  /** Cobro al cliente tal como se le dirá al técnico, p. ej. «$1,200 MXN + IVA». */
  charge: string | null;
  /** Nombre del cliente cuando lo manda ROCA OPS (cita sin contacto ligado). */
  clientName?: string | null;
  /** «recordatorio» = aviso propio del equipo: no ocupa horario ni es una cita. */
  kind?: EventKind;
};

class CalendarNotConfiguredError extends Error {
  constructor() {
    super("El Agendamiento no tiene configurado Google Calendar");
  }
}

let cachedClient: ReturnType<typeof google.calendar> | null = null;

function getClient() {
  if (cachedClient) return cachedClient;
  if (!isCalendarConfigured()) throw new CalendarNotConfiguredError();
  const env = getEnv();
  const credentials = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON!) as {
    client_email: string;
    private_key: string;
  };
  const auth = new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ["https://www.googleapis.com/auth/calendar"],
  });
  cachedClient = google.calendar({ version: "v3", auth });
  return cachedClient;
}

function calendarId(): string {
  return getEnv().GOOGLE_CALENDAR_ID!;
}

/**
 * `extendedProperties.private.source` distingue una cita creada a mano desde
 * este CRM de una agendada por Nea — ambas viven en el mismo calendario, pero
 * la UI quiere poder marcar cuál es cuál sin adivinar por el texto.
 */
const SOURCE_KEY = "source";
const SOURCE_VALUE = "vocero-crm";
/** Ids de técnicos asignados, guardados como CSV — extendedProperties solo
 * acepta valores string, y un id de nanoid nunca trae comas. */
const TECHNICIAN_IDS_KEY = "technicianIds";
const CONTACT_ID_KEY = "contactId";
const ADDRESS_KEY = "address";
const CHARGE_KEY = "charge";
const CLIENT_KEY = "clientName";
const KIND_KEY = "kind";
/** Amarillo «banana» de Google Calendar, para distinguirlo de las citas. */
const REMINDER_COLOR_ID = "5";

function readPrivateProps(
  ev: import("googleapis").calendar_v3.Schema$Event
): Pick<CalendarEvent, "address" | "contactId" | "technicianIds" | "charge" | "clientName" | "kind"> {
  const props = ev.extendedProperties?.private ?? {};
  const rawTechnicianIds = props[TECHNICIAN_IDS_KEY];
  return {
    kind: props[KIND_KEY] === "recordatorio" ? "recordatorio" : "cita",
    address: props[ADDRESS_KEY] ?? null,
    charge: props[CHARGE_KEY] ?? null,
    clientName: props[CLIENT_KEY] ?? null,
    contactId: props[CONTACT_ID_KEY] ?? null,
    technicianIds: rawTechnicianIds ? rawTechnicianIds.split(",").filter(Boolean) : [],
  };
}

export { CalendarNotConfiguredError };

export async function listUpcomingEvents(opts: {
  timeMin: Date;
  timeMax: Date;
}): Promise<CalendarEvent[]> {
  const calendar = getClient();
  const res = await calendar.events.list({
    calendarId: calendarId(),
    timeMin: opts.timeMin.toISOString(),
    timeMax: opts.timeMax.toISOString(),
    singleEvents: true,
    orderBy: "startTime",
    maxResults: 250,
  });
  return (res.data.items ?? [])
    .filter((ev) => ev.id && ev.start?.dateTime && ev.end?.dateTime)
    .map((ev) => ({
      id: ev.id!,
      title: ev.summary ?? "(sin título)",
      description: ev.description ?? null,
      start: ev.start!.dateTime!,
      end: ev.end!.dateTime!,
      createdByNea: ev.extendedProperties?.private?.[SOURCE_KEY] !== SOURCE_VALUE,
      ...readPrivateProps(ev),
    }));
}

export async function createEvent(input: {
  title: string;
  description?: string;
  start: Date;
  end: Date;
  address?: string;
  contactId?: string;
  technicianIds?: string[];
  charge?: string;
  clientName?: string;
  kind?: EventKind;
  /** Id fijo (base32hex) para que un reintento no duplique la cita. */
  id?: string;
}): Promise<CalendarEvent> {
  const calendar = getClient();
  const privateProps: Record<string, string> = { [SOURCE_KEY]: SOURCE_VALUE };
  if (input.address) privateProps[ADDRESS_KEY] = input.address;
  if (input.contactId) privateProps[CONTACT_ID_KEY] = input.contactId;
  if (input.charge) privateProps[CHARGE_KEY] = input.charge;
  if (input.clientName) privateProps[CLIENT_KEY] = input.clientName;
  const esRecordatorio = input.kind === "recordatorio";
  if (esRecordatorio) privateProps[KIND_KEY] = "recordatorio";
  if (input.technicianIds?.length) {
    privateProps[TECHNICIAN_IDS_KEY] = input.technicianIds.join(",");
  }
  const res = await calendar.events.insert({
    calendarId: calendarId(),
    requestBody: {
      id: input.id,
      summary: input.title,
      description: input.description,
      start: { dateTime: input.start.toISOString() },
      end: { dateTime: input.end.toISOString() },
      extendedProperties: { private: privateProps },
      // «Disponible» (transparent): Nea y el cálculo de huecos lo ignoran, así
      // que un recordatorio nunca bloquea un horario de cita.
      ...(esRecordatorio ? { transparency: "transparent", colorId: REMINDER_COLOR_ID } : {}),
    },
  });
  const ev = res.data;
  return {
    id: ev.id!,
    title: ev.summary ?? input.title,
    description: ev.description ?? null,
    start: ev.start!.dateTime!,
    end: ev.end!.dateTime!,
    createdByNea: false,
    address: input.address ?? null,
    charge: input.charge ?? null,
    clientName: input.clientName ?? null,
    contactId: input.contactId ?? null,
    technicianIds: input.technicianIds ?? [],
    kind: esRecordatorio ? "recordatorio" : "cita",
  };
}

export async function deleteEvent(id: string): Promise<void> {
  const calendar = getClient();
  await calendar.events.delete({ calendarId: calendarId(), eventId: id });
}

/**
 * Reagendar: mueve una cita existente a un nuevo horario (`events.patch`) en
 * vez de borrarla y crear una nueva — conserva el mismo id de evento.
 * Funciona tanto sobre citas creadas aquí como sobre las que agendó Nea: es
 * el mismo calendario compartido, mover cualquier evento en él es una
 * operación legítima de agenda, no algo exclusivo de "lo que creó el CRM".
 */
export async function rescheduleEvent(
  id: string,
  input: { start: Date; end: Date }
): Promise<CalendarEvent> {
  const calendar = getClient();
  const res = await calendar.events.patch({
    calendarId: calendarId(),
    eventId: id,
    requestBody: {
      start: { dateTime: input.start.toISOString() },
      end: { dateTime: input.end.toISOString() },
    },
  });
  const ev = res.data;
  return {
    id: ev.id!,
    title: ev.summary ?? "(sin título)",
    description: ev.description ?? null,
    start: ev.start!.dateTime!,
    end: ev.end!.dateTime!,
    createdByNea: ev.extendedProperties?.private?.[SOURCE_KEY] !== SOURCE_VALUE,
    ...readPrivateProps(ev),
  };
}

/**
 * Asignar/desasignar técnico(s) a una cita ya existente, sin tocar su
 * horario — un `events.patch` separado de `rescheduleEvent` porque son
 * acciones distintas para quien las usa (reagendar vs. designar técnico).
 */
export async function assignTechnicians(
  id: string,
  technicianIds: string[],
  /** `undefined` conserva el cobro; cadena vacía lo borra. */
  charge?: string
): Promise<CalendarEvent> {
  const calendar = getClient();
  const current = await calendar.events.get({ calendarId: calendarId(), eventId: id });
  const privateProps = { ...(current.data.extendedProperties?.private ?? {}) };
  if (technicianIds.length > 0) {
    privateProps[TECHNICIAN_IDS_KEY] = technicianIds.join(",");
  } else {
    delete privateProps[TECHNICIAN_IDS_KEY];
  }
  // En un patch, Google solo borra una propiedad si llega vacía.
  if (charge !== undefined) privateProps[CHARGE_KEY] = charge;
  const res = await calendar.events.patch({
    calendarId: calendarId(),
    eventId: id,
    requestBody: { extendedProperties: { private: privateProps } },
  });
  const ev = res.data;
  return {
    id: ev.id!,
    title: ev.summary ?? "(sin título)",
    description: ev.description ?? null,
    start: ev.start!.dateTime!,
    end: ev.end!.dateTime!,
    createdByNea: ev.extendedProperties?.private?.[SOURCE_KEY] !== SOURCE_VALUE,
    ...readPrivateProps(ev),
  };
}

/**
 * Deja escrito en el evento el técnico que asignó ROCA OPS: su nombre visible en
 * el título y en la primera línea de la descripción, un color propio y, si existe
 * en Vocero, su id (propiedad oculta `technicianIds`, que lee la Agenda).
 * `null` quita todo eso. No toca el horario ni el bloque de datos de OPS.
 */
export async function etiquetarTecnico(
  id: string,
  tecnico: { technicianId: string | null; name: string; colorId: string | null } | null,
  datos: { charge?: string; address?: string; clientName?: string } = {}
): Promise<void> {
  const calendar = getClient();
  const current = await calendar.events.get({ calendarId: calendarId(), eventId: id });
  const privateProps = { ...(current.data.extendedProperties?.private ?? {}) };
  if (tecnico?.technicianId) {
    privateProps[TECHNICIAN_IDS_KEY] = tecnico.technicianId;
  } else {
    delete privateProps[TECHNICIAN_IDS_KEY];
  }
  if (datos.charge) privateProps[CHARGE_KEY] = datos.charge;
  if (datos.address) privateProps[ADDRESS_KEY] = datos.address;
  if (datos.clientName) privateProps[CLIENT_KEY] = datos.clientName;
  await calendar.events.patch({
    calendarId: calendarId(),
    eventId: id,
    requestBody: {
      summary: tituloConTecnico(current.data.summary ?? "", tecnico?.name ?? null),
      description: descripcionConTecnico(current.data.description ?? null, tecnico?.name ?? null),
      colorId: tecnico?.colorId ?? null,
      extendedProperties: { private: privateProps },
    },
  });
}

/* --- Calendarios de técnicos (ver server/technician-calendars.ts) ------- */

function codigo(err: unknown): number | undefined {
  return (err as { code?: number }).code;
}

/** Crea un calendario propio de la cuenta de servicio y lo comparte en solo
 * lectura con el correo del técnico (Google le manda la invitación). */
/** Correo que ve los calendarios de los técnicos además de cada técnico: el
 * dueño del calendario del negocio. Sale de GOOGLE_CALENDAR_ID cuando ese id es
 * el calendario principal de una cuenta (un correo), o de
 * CALENDARIOS_TECNICOS_VISTOS_POR. Un calendario @group.calendar.google.com no
 * tiene a quién compartirse, así que sin la variable no se comparte con nadie. */
export function correoQueVeTecnicos(): string | null {
  const env = getEnv();
  const elegido = env.CALENDARIOS_TECNICOS_VISTOS_POR?.trim();
  if (elegido) return elegido.toLowerCase();
  const id = env.GOOGLE_CALENDAR_ID?.trim().toLowerCase() ?? "";
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(id) && !id.endsWith("calendar.google.com")) return id;
  return null;
}

/** Da permiso de solo lectura sobre `calId`. Si ya lo tenía, Google lo deja igual. */
export async function compartirCalendario(calId: string, email: string): Promise<void> {
  await getClient().acl.insert({
    calendarId: calId,
    requestBody: { role: "reader", scope: { type: "user", value: email } },
  });
}

export async function crearCalendarioCompartido(nombre: string, email: string): Promise<string> {
  const calendar = getClient();
  const creado = await calendar.calendars.insert({
    requestBody: { summary: nombre, timeZone: "America/Mexico_City" },
  });
  const id = creado.data.id!;
  try {
    await compartirCalendario(id, email);
  } catch (err) {
    await calendar.calendars.delete({ calendarId: id }).catch(() => undefined);
    throw err;
  }
  return id;
}

export async function borrarCalendario(id: string): Promise<void> {
  await getClient().calendars.delete({ calendarId: id });
}

export type EventoEspejo = {
  id: string;
  summary: string;
  description: string;
  location: string;
  start: string;
  end: string;
  hash: string;
};

/** Deja el calendario `calId` igual a `deseados` desde `timeMin` en adelante;
 * lo anterior se conserva como historial. */
export async function reconciliarCalendario(
  calId: string,
  deseados: EventoEspejo[],
  timeMin: Date,
  timeMax: Date
): Promise<void> {
  const calendar = getClient();
  const res = await calendar.events.list({
    calendarId: calId,
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: true,
    maxResults: 250,
  });
  const actuales = new Map((res.data.items ?? []).map((ev) => [ev.id!, ev]));
  for (const d of deseados) {
    const actual = actuales.get(d.id);
    actuales.delete(d.id);
    if (actual?.extendedProperties?.private?.hash === d.hash) continue;
    const requestBody = {
      id: d.id,
      status: "confirmed",
      summary: d.summary,
      description: d.description,
      location: d.location,
      start: { dateTime: d.start },
      end: { dateTime: d.end },
      extendedProperties: { private: { hash: d.hash } },
    };
    try {
      if (actual) await calendar.events.update({ calendarId: calId, eventId: d.id, requestBody });
      else await calendar.events.insert({ calendarId: calId, requestBody });
    } catch (err) {
      // 409: el id ya existió (cita quitada y vuelta a asignar) — se revive.
      if (codigo(err) !== 409) throw err;
      await calendar.events.update({ calendarId: calId, eventId: d.id, requestBody });
    }
  }
  for (const id of actuales.keys()) {
    await calendar.events.delete({ calendarId: calId, eventId: id });
  }
}
