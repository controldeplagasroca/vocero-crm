import type { FichaDto } from "@/lib/types";
import { DIRECCION_FICHA_KEY } from "@/lib/ficha";

/** Datos con los que se abre el diálogo de nueva cita cuando se agenda desde
 * una conversación de la Bandeja: el cliente, su dirección y la plaga ya
 * vienen llenos y solo falta fecha y hora. */
export type AppointmentPrefill = {
  title?: string;
  notes?: string;
  address?: string;
  durationMin?: number;
  contact?: { id: string; name: string; phone: string | null };
  /** Fecha (AAAA-MM-DD) y hora (HH:MM) sugeridas, en la hora local. */
  date?: string;
  time?: string;
};

const dos = (n: number) => String(n).padStart(2, "0");

/** Convierte un recordatorio en el borrador de una cita: misma fecha, hora y
 * cliente, listo para ajustar y confirmar. */
export function prefillDesdeRecordatorio(ev: {
  title: string;
  description: string | null;
  start: string;
  contactId: string | null;
}): AppointmentPrefill {
  const inicio = new Date(ev.start);
  const resto = ev.title.replace(/^🔔\s*Recordatorio\s*·\s*/u, "");
  const nombre = resto.split(" – ")[0]!.trim();
  return {
    title: `Fumigación — ${nombre}`,
    notes: ev.description ?? "",
    date: `${inicio.getFullYear()}-${dos(inicio.getMonth() + 1)}-${dos(inicio.getDate())}`,
    time: `${dos(inicio.getHours())}:${dos(inicio.getMinutes())}`,
    contact: ev.contactId ? { id: ev.contactId, name: nombre, phone: null } : undefined,
  };
}

/** Título distintivo de un recordatorio: «🔔 Recordatorio · Cliente – nota». */
export function tituloDeRecordatorio(cliente: string, nota: string): string {
  const resumen = nota.trim().split("\n")[0]!.slice(0, 120);
  return `🔔 Recordatorio · ${cliente.trim()}${resumen ? ` – ${resumen}` : ""}`.slice(0, 200);
}

/** Minutos de visita por plaga: los mismos que usa Nea para bloquear el calendario. */
export function duracionPorPlaga(plaga: string): number {
  const p = plaga.toLowerCase();
  if (/chinche|alacr|ara[ñn]a/.test(p)) return 150;
  if (/hormiga|roedor|rata|rat[oó]n/.test(p)) return 120;
  if (/pulga/.test(p)) return 100;
  if (/cucaracha/.test(p)) return 90;
  return 60;
}

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Lo que la conversación ya aportó (la ficha que llena Nea) para precargar la cita. */
export function prefillDesdeFicha(
  contact: { id: string; name: string; phone: string | null },
  ficha: FichaDto
): AppointmentPrefill {
  const plaga = texto(ficha.plaga);
  const direccion = texto(ficha[DIRECCION_FICHA_KEY]) || texto(ficha.geo);
  const lineas = [
    contact.phone ? `Teléfono: +${contact.phone}` : "",
    plaga && `Plaga: ${plaga}`,
    texto(ficha.cotizacion) && `Cotización: ${texto(ficha.cotizacion)}`,
    texto(ficha.notas),
  ].filter(Boolean);
  return {
    title: `Fumigación${plaga ? ` — ${plaga}` : ""} — ${contact.name}`,
    address: direccion,
    notes: lineas.join("\n"),
    durationMin: duracionPorPlaga(plaga),
    contact,
  };
}
