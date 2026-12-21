import { apiError, withAuth } from "@/lib/api";
import { isCalendarConfigured } from "@/lib/env";
import { tableroDelDia } from "@/server/servicios";

export const dynamic = "force-dynamic";

/** Fork ROCA — Tablero del día (Trabajo → Servicios). GET /api/servicios?fecha=YYYY-MM-DD */
export const GET = withAuth(async (session, req: Request) => {
  if (!isCalendarConfigured()) {
    return apiError(503, "not_configured", "El Agendamiento no tiene configurado Google Calendar todavía");
  }
  const fecha = new URL(req.url).searchParams.get("fecha");
  return Response.json(await tableroDelDia(session.organizationId, fecha));
});
