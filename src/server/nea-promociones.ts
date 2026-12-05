import { neaFetch, NeaError } from "@/server/nea-citas";

/** Promoción del catálogo de Nea (plantilla de WhatsApp con vigencia). */
export type PromocionNea = {
  clave: string;
  nombre: string;
  plantilla: string;
  /** Texto tal como lo recibe el cliente; `[nombre]` marca dónde va su nombre. */
  texto: string;
  vigenteDesde: string;
  vigenteHasta: string;
  vigente: boolean;
  envios: Record<string, number>;
};

export type ListaPromociones = {
  activas: boolean;
  pausadas: boolean;
  promociones: PromocionNea[];
};

export type ResultadoEncolado = {
  promocion: string;
  enCola: number;
  yaEstaban: number;
  saltados: string[];
};

async function leer<T>(res: Response, fallo: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    // 400/409 de Nea traen el motivo en español (fuera de vigencia, apagada…); 401 es un secreto mal puesto.
    const status = res.status === 400 || res.status === 409 ? res.status : 502;
    throw new NeaError(status, "nea_error", data.error ?? fallo);
  }
  return data;
}

export async function listarPromociones(): Promise<ListaPromociones> {
  return leer(await neaFetch("/api/promociones"), "Nea no pudo listar las promociones");
}

/** Pone en cola la promoción; Nea la envía de uno en uno y hace cumplir sus límites. */
export async function encolarPromocion(
  promocion: string,
  destinatarios: { nombre: string; telefono: string }[]
): Promise<ResultadoEncolado> {
  const res = await neaFetch("/api/promociones/enviar", {
    method: "POST",
    body: JSON.stringify({ promocion, destinatarios }),
  });
  return leer(res, "Nea no pudo poner la promoción en cola");
}
