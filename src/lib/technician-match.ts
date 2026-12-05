const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** «alan» o «Alan Hernández» → el técnico, solo si no hay duda de cuál es. */
export function buscarTecnico<T extends { name: string }>(lista: T[], dicho: string): T | null {
  const q = normal(dicho);
  if (!q) return null;
  const exactos = lista.filter((t) => normal(t.name) === q);
  if (exactos.length === 1) return exactos[0]!;
  const parciales = lista.filter((t) => normal(t.name).split(/\s+/).includes(q));
  return parciales.length === 1 ? parciales[0]! : null;
}
