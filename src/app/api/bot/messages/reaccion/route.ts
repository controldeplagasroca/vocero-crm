import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { REACCION_ERROR_STATUS, ReaccionError, reaccionar } from "@/server/inbox/reacciones";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ conversationId: z.string().min(1) });

/**
 * Fork ROCA — El bot contesta un «gracias» con 👍 en lugar de escribir.
 * Con la IA en pausa no hace nada: ese chat es de una persona.
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;
  const { conversationId } = body.data;

  const db = getDb();
  const [chat] = await db
    .select({ aiEnabled: schema.conversation.aiEnabled, handoffAt: schema.conversation.handoffAt })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  if (!chat) return apiError(404, "not_found", "Conversación no encontrada");
  if (!chat.aiEnabled || chat.handoffAt) return apiError(409, "ai_paused", "La IA está en pausa");

  const [ultimo] = await db
    .select({ id: schema.message.id })
    .from(schema.message)
    .where(
      scoped(
        schema.message.organizationId,
        organizationId,
        and(
          eq(schema.message.conversationId, conversationId),
          eq(schema.message.direction, "in"),
          isNotNull(schema.message.waMessageId)
        )
      )
    )
    .orderBy(desc(schema.message.createdAt))
    .limit(1);
  if (!ultimo) return apiError(404, "not_found", "No hay mensaje del cliente");

  try {
    await reaccionar({
      organizationId,
      conversationId,
      messageId: ultimo.id,
      emoji: "👍",
      userId: null,
    });
  } catch (err) {
    if (err instanceof ReaccionError) {
      return apiError(REACCION_ERROR_STATUS[err.code], err.code, err.message);
    }
    throw err;
  }
  return Response.json({ ok: true });
}
