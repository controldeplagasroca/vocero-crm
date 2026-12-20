import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { isCalendarConfigured } from "@/lib/env";
import { createEvent, listUpcomingEvents } from "@/server/calendar";
import { backfillContactAddress } from "@/server/contacts";

export const dynamic = "force-dynamic";

/** Rango por defecto: 14 días atrás a 60 días adelante — suficiente para ver
 * lo reciente y lo agendado a futuro sin paginar. */
function defaultRange() {
  const now = new Date();
  const timeMin = new Date(now);
  timeMin.setDate(timeMin.getDate() - 14);
  const timeMax = new Date(now);
  timeMax.setDate(timeMax.getDate() + 60);
  return { timeMin, timeMax };
}

export const GET = withAuth(async (_session, req: Request) => {
  if (!isCalendarConfigured()) {
    return apiError(
      503,
      "not_configured",
      "El Agendamiento no tiene configurado Google Calendar todavía"
    );
  }
  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  // Rango explícito para las vistas de semana/mes; sin parámetros, el rango
  // por defecto (compatibilidad con quien ya llamaba este endpoint así).
  const { timeMin, timeMax } =
    from && to ? { timeMin: new Date(from), timeMax: new Date(to) } : defaultRange();
  if (Number.isNaN(timeMin.getTime()) || Number.isNaN(timeMax.getTime())) {
    return apiError(422, "invalid_range", "from/to deben ser fechas ISO válidas");
  }
  const events = await listUpcomingEvents({ timeMin, timeMax });
  return Response.json({ events });
});

const postSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  start: z.string().datetime(),
  end: z.string().datetime(),
  address: z.string().trim().max(300).optional(),
  contactId: z.string().min(1).optional(),
  technicianIds: z.array(z.string().min(1)).max(10).optional(),
  charge: z.string().trim().max(60).optional(),
  kind: z.enum(["cita", "recordatorio"]).optional(),
});

export const POST = withAuth(async (session, req: Request) => {
  if (!isCalendarConfigured()) {
    return apiError(
      503,
      "not_configured",
      "El Agendamiento no tiene configurado Google Calendar todavía"
    );
  }
  const body = await parseBody(req, postSchema);
  if (!body.ok) return body.response;

  const start = new Date(body.data.start);
  const end = new Date(body.data.end);
  if (end <= start) {
    return apiError(422, "invalid_range", "La hora de fin debe ser después del inicio");
  }

  const event = await createEvent({
    title: body.data.title,
    description: body.data.description,
    start,
    end,
    address: body.data.address,
    contactId: body.data.contactId,
    technicianIds: body.data.technicianIds,
    charge: body.data.charge,
    kind: body.data.kind,
  });

  // Si la cita trae cliente + dirección, se aprovecha para completar su
  // ficha — pero solo si todavía no tiene una (ver backfillContactAddress):
  // "se va obteniendo si es que agenda", nunca pisa lo que ya se sabía.
  if (body.data.contactId && body.data.address) {
    await backfillContactAddress(session.organizationId, body.data.contactId, body.data.address);
  }

  return Response.json({ event });
});
