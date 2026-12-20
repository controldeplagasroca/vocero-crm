/** Varios adjuntos en el compositor: se mandan uno por uno (WhatsApp no agrupa),
 * y el servidor valida tipo y tamaño de cada uno. */
export const MAX_ADJUNTOS = 10;

/** Suma los nuevos a los que ya estaban, sin repetir y sin pasar del tope. */
export function sumarAdjuntos(
  actuales: readonly File[],
  nuevos: readonly File[]
): { files: File[]; sobraron: number } {
  const clave = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
  const vistos = new Set(actuales.map(clave));
  const files = [...actuales];
  let sobraron = 0;
  for (const f of nuevos) {
    if (vistos.has(clave(f))) continue;
    if (files.length >= MAX_ADJUNTOS) {
      sobraron++;
      continue;
    }
    vistos.add(clave(f));
    files.push(f);
  }
  return { files, sobraron };
}
