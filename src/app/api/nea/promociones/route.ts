import { apiError, withAuth } from "@/lib/api";
import { isNeaConfigured, NeaError } from "@/server/nea-citas";
import { listarPromociones } from "@/server/nea-promociones";

export const dynamic = "force-dynamic";

/** Promociones disponibles para el botón «Enviar promoción» (solo el propietario). */
export const GET = withAuth(async (session) => {
  if (session.role !== "owner") return apiError(403, "forbidden", "Solo el propietario puede enviar promociones");
  if (!isNeaConfigured()) return Response.json({ conectada: false, activas: false, pausadas: false, promociones: [] });
  try {
    return Response.json({ conectada: true, ...(await listarPromociones()) });
  } catch (e) {
    if (e instanceof NeaError) return apiError(e.status, e.codigo, e.message);
    throw e;
  }
});
