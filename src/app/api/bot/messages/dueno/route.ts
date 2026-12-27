import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { pausarIaTrasEnvioDeLaBandeja } from "@/server/inbox/pausa-manual";
import { SendError, sendText } from "@/server/inbox/send";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  conversationId: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1).max(4096),
});

/**
 * Fork ROCA — Un mensaje que escribió el DUEÑO y dicta por WhatsApp (ya
 * confirmado). Sale como de una persona: aunque la IA esté en pausa, y la deja
 * en pausa, igual que si hubiera contestado desde la Bandeja. Respeta la
 * ventana de 24 h.
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  const { conversationId, text } = body.data;

  try {
    const result = await sendText({ conversationId, organizationId, text });
    await pausarIaTrasEnvioDeLaBandeja(organizationId, conversationId);
    return Response.json({ messageId: result.messageId });
  } catch (err) {
    if (err instanceof SendError) return apiError(409, err.code, err.message);
    throw err;
  }
}
