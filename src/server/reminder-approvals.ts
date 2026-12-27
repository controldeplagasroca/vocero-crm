/** Fork ROCA — La lista del día que el dueño autoriza por WhatsApp (Nea la trae y contesta). */
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { isRemindersConfigured } from "@/lib/env";
import { armarLote, elegidos, type Lote } from "@/lib/reminder-approvals";
import { todayInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { fetchDueClients, getReminderSettings, sendReminderMessage, wasRecentlyReminded } from "@/server/reminders";

type Estado = { reminderBatch?: Lote; reminderAsked?: Record<string, string> };

async function leer(organizationId: string): Promise<Record<string, unknown> & Estado> {
  const rows = await getDb()
    .select({ metadata: schema.organization.metadata })
    .from(schema.organization)
    .where(eq(schema.organization.id, organizationId))
    .limit(1);
  try {
    return JSON.parse(rows[0]?.metadata ?? "{}") as Record<string, unknown> & Estado;
  } catch {
    return {};
  }
}

async function guardar(organizationId: string, cambios: Estado) {
  const meta = { ...(await leer(organizationId)), ...cambios };
  await getDb()
    .update(schema.organization)
    .set({ metadata: JSON.stringify(meta) })
    .where(eq(schema.organization.id, organizationId));
}

async function hoyEn(organizationId: string) {
  return todayInTz(new Date(), await businessTimezone(organizationId));
}

/** La lista de hoy; se arma una vez y repetir la llamada da la misma. */
export async function listaDeHoy(organizationId: string): Promise<{ activo: boolean; lote: Lote | null }> {
  const settings = await getReminderSettings(organizationId);
  if (!settings.askFirst || !settings.templateId || !isRemindersConfigured()) {
    return { activo: false, lote: null };
  }
  const hoy = await hoyEn(organizationId);
  const meta = await leer(organizationId);
  if (meta.reminderBatch?.date === hoy) return { activo: true, lote: meta.reminderBatch };

  const { overdue, upcoming } = await fetchDueClients();
  const candidatos = [];
  for (const c of [...overdue, ...upcoming]) {
    if (await wasRecentlyReminded(organizationId, c.clientId)) continue;
    const { clientId, fullName, phone, nextTreatmentDate } = c;
    candidatos.push({ clientId, fullName, phone, nextTreatmentDate });
  }
  const { lote, preguntados } = armarLote(candidatos, meta.reminderAsked ?? {}, hoy);
  await guardar(organizationId, { reminderBatch: lote, reminderAsked: preguntados });
  return { activo: true, lote };
}

export type Respuesta =
  | { ok: false; motivo: "sin_lista" }
  | { ok: true; enviados: string[]; fallidos: string[] };

/** El dueño autorizó (o rechazó) la lista de HOY. Una lista de ayer ya venció. */
export async function resolverLista(
  organizationId: string,
  opts: { enviar: boolean; numeros?: number[] }
): Promise<Respuesta> {
  const settings = await getReminderSettings(organizationId);
  const lote = (await leer(organizationId)).reminderBatch;
  if (!settings.templateId || !lote || lote.closed || lote.date !== (await hoyEn(organizationId))) {
    return { ok: false, motivo: "sin_lista" };
  }
  const enviados: string[] = [];
  const fallidos: string[] = [];
  if (!opts.enviar) {
    await guardar(organizationId, { reminderBatch: { ...lote, closed: true } });
    return { ok: true, enviados, fallidos };
  }
  for (const c of elegidos(lote, opts.numeros)) {
    if (await wasRecentlyReminded(organizationId, c.clientId)) continue;
    try {
      await sendReminderMessage({
        organizationId,
        rocaClientId: c.clientId,
        phone: c.phone,
        fullName: c.fullName,
        templateId: settings.templateId,
        variables: [c.fullName],
        sentBy: "manual",
      });
      enviados.push(c.fullName);
    } catch {
      fallidos.push(c.fullName);
    }
  }
  return { ok: true, enviados, fallidos };
}
