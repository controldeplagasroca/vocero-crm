import { apiError } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { listaDeHoy } from "@/server/reminder-approvals";

export const dynamic = "force-dynamic";

/** Fork ROCA — Recordatorios de hoy que el dueño debe autorizar. GET → {activo, lote} */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  return Response.json(await listaDeHoy(organizationId));
}
