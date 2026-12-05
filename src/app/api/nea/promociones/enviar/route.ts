import { inArray } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { isNeaConfigured, NeaError } from "@/server/nea-citas";
import { encolarPromocion } from "@/server/nea-promociones";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  promocion: z.string().trim().min(1).max(60),
  contactIds: z.array(z.string().min(1)).min(1).max(500),
});

/**
 * Pone en cola una promoción para los contactos elegidos. El envío lo hace Nea
 * (plantilla aprobada en Meta, horario, tope diario, nunca repetir, «no contactar»):
 * aquí solo se arma la lista. Archivados y contactos sin teléfono se omiten.
 */
export const POST = withAuth(async (session, req: Request) => {
  if (session.role !== "owner") return apiError(403, "forbidden", "Solo el propietario puede enviar promociones");
  if (!isNeaConfigured()) return apiError(503, "not_configured", "Nea no está conectada (NEA_BASE_URL / NEA_API_SECRET)");
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;

  const rows = await getDb()
    .select({
      id: schema.contact.id,
      name: schema.contact.name,
      phone: schema.contact.phone,
      archivedAt: schema.contact.archivedAt,
    })
    .from(schema.contact)
    .where(scoped(schema.contact.organizationId, session.organizationId, inArray(schema.contact.id, body.data.contactIds)));

  const elegibles = rows.filter((c) => !c.archivedAt && c.phone);
  if (elegibles.length === 0) {
    return apiError(422, "sin_destinatarios", "Ningún contacto elegido tiene teléfono o todos están archivados");
  }

  try {
    const resultado = await encolarPromocion(
      body.data.promocion,
      elegibles.map((c) => ({ nombre: c.name, telefono: c.phone as string }))
    );
    console.info(
      `[promociones] ${session.userId} puso «${body.data.promocion}» en cola: ${resultado.enCola} nuevos de ${elegibles.length}`
    );
    return Response.json({ ...resultado, omitidos: body.data.contactIds.length - elegibles.length }, { status: 202 });
  } catch (e) {
    if (e instanceof NeaError) return apiError(e.status, e.codigo, e.message);
    throw e;
  }
});
