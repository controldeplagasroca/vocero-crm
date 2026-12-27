/**
 * Fork ROCA — Dirección del panel de ROCA OPS que se muestra como pestaña.
 * `OPS_PANEL_URL` manda; si no está, sirve `ROCA_OPS_BASE_URL` cuando es https
 * (una dirección interna de la red no abre en el navegador).
 */
export function opsPanelUrl(env: Record<string, string | undefined> = process.env): string | null {
  const url = env.OPS_PANEL_URL?.trim() || env.ROCA_OPS_BASE_URL?.trim();
  return url?.startsWith("https://") ? url.replace(/\/$/, "") : null;
}
