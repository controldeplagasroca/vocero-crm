import { createHash } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isCalendarConfigured } from "@/lib/env";
import {
  colorParaTecnico,
  descripcionConTecnico,
  tituloConTecnico,
} from "@/lib/technician-label";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { createEvent, etiquetarTecnico, listUpcomingEvents } from "@/server/calendar";
import { buscarTecnico } from "@/lib/technician-match";

export const dynamic = "force-dynamic";

const schemaCita = z.object({
  /** Identifica el pedido (id del mensaje de WhatsApp): reintentar no duplica. */
  key: z.string().min(1).max(200),
  service: z.string().trim().min(1).max(150),
  client: z.string().trim().min(1).max(120),
  start: z.string().datetime({ offset: true }),
  durationMin: z.number().int().min(15).max(600).default(60),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  charge: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(1000).optional(),
  technician: z.string().trim().max(120).optional(),
  /** Varios técnicos en el mismo servicio (la ruta del día: «ALAN Y JOTA»). Manda sobre `technician`. */
  technicians: z.array(z.string().trim().min(1).max(120)).max(5).optional(),
});

/** Alta de una cita que el dueño dicta a Nea por WhatsApp. POST /api/bot/citas */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  if (!isCalendarConfigured()) {
    return apiError(503, "not_configured", "El calendario no está configurado");
  }
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, schemaCita);
  if (!body.ok) return body.response;
  const d = body.data;

  const tecnicos = await getDb()
    .select()
    .from(schema.technician)
    .where(
      scoped(schema.technician.organizationId, organizationId, eq(schema.technician.active, true))
    )
    .orderBy(asc(schema.technician.createdAt));
  const pedidos = d.technicians?.length ? d.technicians : d.technician ? [d.technician] : [];
  const asignados = pedidos.map((nombre) => buscarTecnico(tecnicos, nombre));
  if (asignados.some((t) => !t)) {
    return Response.json(
      { error: { code: "unknown_technician" }, technicians: tecnicos.map((t) => t.name) },
      { status: 422 }
    );
  }
  const elegidos = [...new Map(asignados.map((t) => [t!.id, t!])).values()];
  const tecnico = elegidos.length === 1 ? elegidos[0]! : null;
  const nombres = elegidos.length ? elegidos.map((t) => t.name).join(" y ") : null;

  const start = new Date(d.start);
  const end = new Date(start.getTime() + (d.durationMin ?? 60) * 60_000);
  const id = createHash("sha1").update(`bot:${d.key}`).digest("hex");
  const cercanas = await listUpcomingEvents({ timeMin: start, timeMax: end });
  const empalmes = cercanas.filter((ev) => ev.id !== id && ev.kind !== "recordatorio").map((ev) => ev.title);
  const descripcion = [d.phone ? `Teléfono: ${d.phone}` : null, d.notes ?? null]
    .filter(Boolean)
    .join("\n");
  const title = `${d.service} — ${d.client}`;

  try {
    await createEvent({
      id,
      title: tituloConTecnico(title, nombres),
      description: descripcionConTecnico(descripcion, nombres),
      start,
      end,
      address: d.address,
      charge: d.charge,
      clientName: d.client,
      technicianIds: elegidos.length ? elegidos.map((t) => t.id) : undefined,
    });
  } catch (err) {
    if ((err as { code?: number }).code !== 409) throw err;
    return Response.json({
      id,
      duplicated: true,
      technician: elegidos[0]?.name ?? null,
      technicians: elegidos.map((t) => t.name),
      overlaps: [],
    });
  }
  if (tecnico) {
    // El color por técnico es cosmético: si falla, la cita ya quedó. Con varios
    // técnicos no se etiqueta: dejaría solo al primero en la cita.
    await etiquetarTecnico(id, {
      technicianId: tecnico.id,
      name: tecnico.name,
      colorId: colorParaTecnico(
        tecnico.id,
        tecnicos.map((t) => t.id)
      ),
    }).catch(() => undefined);
  }
  return Response.json({
    id,
    duplicated: false,
    technician: elegidos[0]?.name ?? null,
    technicians: elegidos.map((t) => t.name),
    overlaps: empalmes,
  });
}
