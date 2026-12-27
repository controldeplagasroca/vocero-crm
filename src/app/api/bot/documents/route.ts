import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { apiError } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { SendError, sendMediaMessage } from "@/server/inbox/send";
import { MediaValidationError } from "@/server/whatsapp/media";

export const dynamic = "force-dynamic";

/** Una cotización pesa unas decenas de KB: 5 MB sobra y evita abusos. */
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * El cerebro externo manda un PDF al cliente A TRAVÉS del CRM: el token de
 * WhatsApp no sale de aquí. Multipart: `conversationId`, `file` (PDF) y
 * `caption` opcional. Mismo gate de pausa que `/api/bot/messages`; el archivo
 * queda en el hilo marcado como IA.
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;

  const organizationId = await resolveInstanceOrg();
  if (!organizationId) {
    return apiError(409, "no_org", "La instancia aún no tiene organización");
  }

  const form = await req.formData().catch(() => null);
  const conversationId = form?.get("conversationId");
  const file = form?.get("file");
  if (typeof conversationId !== "string" || !conversationId || !(file instanceof File)) {
    return apiError(422, "invalid_body", "Faltan `conversationId` y `file` (multipart)");
  }
  if (file.type !== "application/pdf") {
    return apiError(415, "unsupported_type", "Solo se aceptan archivos PDF");
  }
  if (file.size > MAX_BYTES) {
    return apiError(413, "too_large", "El PDF excede 5 MB");
  }
  const captionRaw = form?.get("caption");
  const caption =
    typeof captionRaw === "string" && captionRaw.trim()
      ? captionRaw.trim().slice(0, 1024)
      : undefined;

  const db = getDb();
  const convs = await db
    .select({
      aiEnabled: schema.conversation.aiEnabled,
      handoffAt: schema.conversation.handoffAt,
    })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId)
      )
    )
    .limit(1);
  const conv = convs[0];
  if (!conv) return apiError(404, "not_found", "Conversación no encontrada");
  if (!conv.aiEnabled || conv.handoffAt) {
    return apiError(409, "ai_paused", "La IA está en pausa en esta conversación");
  }

  try {
    const result = await sendMediaMessage({
      conversationId,
      organizationId,
      file: {
        data: Buffer.from(await file.arrayBuffer()),
        mimeType: "application/pdf",
        fileName: file.name || "documento.pdf",
      },
      caption,
      aiGenerated: true,
    });
    return Response.json({ messageId: result.messageId });
  } catch (err) {
    if (err instanceof MediaValidationError) {
      return apiError(415, err.code, err.message);
    }
    if (err instanceof SendError) {
      if (err.code === "window_closed") {
        return apiError(409, "window_closed", err.message);
      }
      if (err.code === "sandbox_violation") {
        return apiError(409, "sandbox_violation", err.message);
      }
      if (err.code === "message_limit") {
        return apiError(409, "message_limit", err.message);
      }
      return apiError(502, err.code, err.message);
    }
    throw err;
  }
}
