import { createHash } from "node:crypto";
import { zonedWallClockToUtc } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { createEvent } from "@/server/calendar";

/**
 * Fork ROCA — Recordatorio o actividad en el Agendamiento: un evento
 * «recordatorio», que no ocupa horario, no sale en Servicios y no le escribe a
 * nadie. El mismo `clave` no duplica. Devuelve false si la fecha no es válida.
 */
export async function crearRecordatorio(
  organizationId: string,
  datos: { clave: string; titulo: string; fecha: string; hora?: string; nota?: string }
): Promise<boolean> {
  const zona = await businessTimezone(organizationId);
  const start = zonedWallClockToUtc(datos.fecha, datos.hora ?? "10:00", zona);
  if (!start) return false;
  try {
    await createEvent({
      // Google pide ids en base32hex: un hash hexadecimal cumple.
      id: createHash("sha256").update(datos.clave).digest("hex").slice(0, 40),
      title: datos.titulo,
      description: datos.nota,
      start,
      end: new Date(start.getTime() + 30 * 60_000),
      kind: "recordatorio",
    });
  } catch (err) {
    // 409: ya existe con ese id (reintento).
    if ((err as { code?: number }).code !== 409) throw err;
  }
  return true;
}
