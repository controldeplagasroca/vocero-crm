import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { resolverLista } from "@/server/reminder-approvals";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  enviar: z.boolean(),
  numeros: z.array(z.number().int().positive()).max(20).optional(),
});

/** Fork ROCA — La respuesta del dueño: manda (todos o algunos) o ninguno. */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  return Response.json(await resolverLista(organizationId, body.data));
}
