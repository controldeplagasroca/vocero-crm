import { and, eq } from "drizzle-orm";
import { apiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { digitsOnly, normalizeText } from "@/lib/search";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { isWindowOpen } from "@/server/inbox/window";

export const dynamic = "force-dynamic";

const TOPE = 5;

/**
 * Fork ROCA — A quién le quiere escribir el dueño: busca por nombre o teléfono
 * entre las conversaciones de WhatsApp. GET /api/bot/contacts?q=
 */
export async function GET(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const organizationId = await resolveInstanceOrg();
  if (!organizationId) return apiError(409, "no_org", "La instancia aún no tiene organización");

  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  const digitos = digitsOnly(q);
  // Con 8 o más dígitos es un teléfono; si no, palabras del nombre.
  const porTelefono = digitos.length >= 8 && !/[a-záéíóúñ]/i.test(q);
  const palabras = normalizeText(q).split(/\s+/).filter(Boolean);
  if (!porTelefono && (q.length < 2 || palabras.length === 0)) {
    return apiError(422, "busqueda_corta", "Indica un nombre o un teléfono");
  }

  const filas = await getDb()
    .select({
      conversationId: schema.conversation.id,
      nombre: schema.contact.name,
      telefono: schema.contact.phone,
      identidad: schema.contact.waIdentity,
      lastInboundAt: schema.conversation.lastInboundAt,
    })
    .from(schema.conversation)
    .innerJoin(schema.contact, eq(schema.conversation.contactId, schema.contact.id))
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        and(eq(schema.conversation.channel, "whatsapp"), eq(schema.conversation.isTest, false))
      )
    );

  const ahora = new Date();
  const hallados = filas
    .filter((f) => {
      if (porTelefono) {
        return digitsOnly(f.telefono ?? f.identidad).endsWith(digitos.slice(-10));
      }
      const nombre = normalizeText(f.nombre);
      return palabras.every((p) => nombre.includes(p));
    })
    .sort((a, b) => (b.lastInboundAt?.getTime() ?? 0) - (a.lastInboundAt?.getTime() ?? 0));

  return Response.json({
    total: hallados.length,
    contactos: hallados.slice(0, TOPE).map((f) => ({
      conversationId: f.conversationId,
      nombre: f.nombre,
      telefono: f.telefono ?? f.identidad,
      ventanaAbierta: isWindowOpen(f.lastInboundAt, ahora),
    })),
  });
}
