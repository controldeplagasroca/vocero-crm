import { and, desc, eq } from "drizzle-orm";
import { apiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { businessTimezone } from "@/server/analytics/period";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";

export const dynamic = "force-dynamic";

const TOPE = 60;
const ADJUNTOS: Record<string, string> = {
  image: "[imagen]",
  audio: "[audio]",
  video: "[video]",
  document: "[documento]",
  location: "[ubicación]",
  contacts: "[contacto]",
  sticker: "[sticker]",
};

/**
 * Fork ROCA — Lo último que se habló con un cliente, para cuando el dueño le
 * pregunta a Nea. GET /api/bot/contacts/messages?conversationId=&limit=
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");

  const params = new URL(req.url).searchParams;
  const conversationId = params.get("conversationId") ?? "";
  if (!conversationId) return apiError(422, "invalid", "Falta conversationId");
  const limite = Math.min(TOPE, Math.max(1, Math.round(Number(params.get("limit")) || 30)));

  const db = getDb();
  const [chat] = await db
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        and(eq(schema.conversation.id, conversationId), eq(schema.conversation.isTest, false))
      )
    )
    .limit(1);
  if (!chat) return apiError(404, "not_found", "Conversación no encontrada");

  const filas = await db
    .select({
      direction: schema.message.direction,
      type: schema.message.type,
      text: schema.message.text,
      origin: schema.message.origin,
      status: schema.message.status,
      createdAt: schema.message.createdAt,
    })
    .from(schema.message)
    .where(
      scoped(
        schema.message.organizationId,
        organizationId,
        eq(schema.message.conversationId, conversationId)
      )
    )
    .orderBy(desc(schema.message.createdAt))
    .limit(limite);

  const zona = await businessTimezone(organizationId);
  const fecha = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zona,
    dateStyle: "short",
    timeStyle: "short",
  });

  return Response.json({
    mensajes: filas.reverse().map((m) => ({
      fecha: fecha.format(m.createdAt),
      de: m.direction === "in" ? "cliente" : m.origin === "ai" ? "nea" : "negocio",
      texto: [ADJUNTOS[m.type], m.text, m.status === "failed" ? "(no se entregó)" : null]
        .filter(Boolean)
        .join(" ")
        .slice(0, 1000),
    })),
  });
}
