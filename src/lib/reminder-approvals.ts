/**
 * Fork ROCA — Recordatorios que el dueño autoriza. Aquí, lo puro: qué entra en
 * la lista de hoy y cuáles quiso mandar. Sin respuesta ese día, no sale nada.
 */
export type PorAutorizar = {
  n: number;
  clientId: string;
  fullName: string;
  phone: string;
  nextTreatmentDate: string | null;
};

export type Lote = { date: string; items: PorAutorizar[]; closed?: boolean };

/** A quien no se autorizó no se le vuelve a preguntar antes de una semana. */
export const DIAS_SIN_REPETIR = 7;
export const TOPE_POR_DIA = 10;

export function armarLote(
  candidatos: Omit<PorAutorizar, "n">[],
  preguntados: Record<string, string>,
  hoy: string
): { lote: Lote; preguntados: Record<string, string> } {
  const limite = new Date(Date.parse(`${hoy}T00:00:00Z`) - DIAS_SIN_REPETIR * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const vigentes = Object.fromEntries(Object.entries(preguntados).filter(([, f]) => f > limite));
  const items = candidatos
    .filter((c) => !vigentes[c.clientId])
    .slice(0, TOPE_POR_DIA)
    .map((c, i) => ({ n: i + 1, ...c }));
  for (const item of items) vigentes[item.clientId] = hoy;
  return { lote: { date: hoy, items }, preguntados: vigentes };
}

/** Sin números = todos. Un número que no está en la lista se ignora. */
export function elegidos(lote: Lote, numeros?: number[]): PorAutorizar[] {
  return numeros?.length ? lote.items.filter((i) => numeros.includes(i.n)) : lote.items;
}
