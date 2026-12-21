/**
 * Fork ROCA — Dónde anda cada técnico, para el mapa de Trabajo → Servicios.
 *
 * Conector opcional (ADR-001): sin TRACCAR_URL no existe. La app Traccar Client
 * de cada técnico le manda su ubicación a un servidor Traccar propio; Vocero
 * solo lee la última posición por dispositivo con un usuario de solo lectura y
 * NO la guarda. Si Traccar no contesta, el mapa lo dice y lo demás sigue igual.
 *
 * Privacidad: fuera de GPS_HORARIO y GPS_DIAS no se devuelve ninguna ubicación,
 * aunque el teléfono siga mandando. El dispositivo se liga al técnico por nombre
 * (el del dispositivo en Traccar = el del técnico en Vocero).
 */
import { getEnv, isGpsConfigured } from "@/lib/env";
import { buscarTecnico } from "@/lib/technician-match";

const NUDOS_A_KMH = 1.852;
/** Más vieja que esto, la ubicación ya no se pinta: el técnico sale «sin señal». */
export const MAX_MINUTOS = 120;
const TIEMPO_MAX_MS = 8_000;

export type UbicacionTecnico = {
  tecnico: string;
  lat: number;
  lng: number;
  velocidadKmh: number;
  fecha: string;
  minutos: number;
  bateria: number | null;
};

export type MapaDto =
  | { configurado: false }
  | { configurado: true; enHorario: false; horario: string }
  | {
      configurado: true;
      enHorario: true;
      horario: string;
      ubicaciones: UbicacionTecnico[];
      sinSenal: string[];
      error?: string;
    };

type Dispositivo = { id: number; name: string; disabled?: boolean };
type Posicion = {
  deviceId: number;
  latitude: number;
  longitude: number;
  speed?: number;
  fixTime?: string;
  deviceTime?: string;
  attributes?: { batteryLevel?: number };
};

/** Días tipo «1-6» o «1-5,7» → conjunto (1=lunes … 7=domingo). */
export function diasPermitidos(dias: string): Set<number> {
  const out = new Set<number>();
  for (const tramo of dias.split(",")) {
    const [a, b] = tramo.split("-").map(Number);
    if (!a) continue;
    for (let d = a; d <= (b ?? a); d++) out.add(d);
  }
  return out;
}

/** ¿Este instante cae en el horario de trabajo del negocio? */
export function dentroDeHorario(
  ahora: Date,
  zona: string,
  horario: string,
  dias: string,
): boolean {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(ahora);
  const valor = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  const dia =
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
      valor("weekday"),
    ) + 1;
  if (!diasPermitidos(dias).has(dia)) return false;
  const hhmm = `${valor("hour")}:${valor("minute")}`;
  const [desde, hasta] = horario.split("-");
  return Boolean(desde && hasta) && hhmm >= desde! && hhmm < hasta!;
}

/** Dispositivos + posiciones de Traccar → ubicación por técnico de Vocero. Puro. */
export function ubicacionesPorTecnico(
  dispositivos: Dispositivo[],
  posiciones: Posicion[],
  tecnicos: { name: string }[],
  ahora: Date,
): { ubicaciones: UbicacionTecnico[]; sinSenal: string[] } {
  const ultima = new Map<number, Posicion>();
  for (const p of posiciones) {
    const previa = ultima.get(p.deviceId);
    if (!previa || (p.fixTime ?? "") > (previa.fixTime ?? ""))
      ultima.set(p.deviceId, p);
  }
  const ubicaciones: UbicacionTecnico[] = [];
  const sinSenal: string[] = [];
  for (const d of dispositivos) {
    if (d.disabled) continue;
    const tecnico = buscarTecnico(tecnicos, d.name);
    if (!tecnico) continue; // un dispositivo que no es de un técnico no se enseña
    const p = ultima.get(d.id);
    const fecha = p?.fixTime ?? p?.deviceTime;
    const minutos = fecha
      ? Math.floor((ahora.getTime() - Date.parse(fecha)) / 60_000)
      : Infinity;
    if (!p || !fecha || minutos > MAX_MINUTOS) {
      sinSenal.push(tecnico.name);
      continue;
    }
    ubicaciones.push({
      tecnico: tecnico.name,
      lat: p.latitude,
      lng: p.longitude,
      velocidadKmh: Math.round((p.speed ?? 0) * NUDOS_A_KMH),
      fecha,
      minutos: Math.max(0, minutos),
      bateria:
        typeof p.attributes?.batteryLevel === "number"
          ? p.attributes.batteryLevel
          : null,
    });
  }
  return { ubicaciones, sinSenal };
}

async function leerTraccar<T>(ruta: string): Promise<T> {
  const env = getEnv();
  const base = env.TRACCAR_URL!.replace(/\/+$/, "");
  const auth = Buffer.from(
    `${env.TRACCAR_USER}:${env.TRACCAR_PASSWORD}`,
  ).toString("base64");
  const res = await fetch(`${base}${ruta}`, {
    headers: { authorization: `Basic ${auth}`, accept: "application/json" },
    signal: AbortSignal.timeout(TIEMPO_MAX_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Traccar ${ruta} devolvió ${res.status}`);
  return (await res.json()) as T;
}

export async function mapaDeTecnicos(
  zona: string,
  tecnicos: { name: string }[],
  ahora = new Date(),
): Promise<MapaDto> {
  if (!isGpsConfigured()) return { configurado: false };
  const env = getEnv();
  const horario = env.GPS_HORARIO;
  if (!dentroDeHorario(ahora, zona, horario, env.GPS_DIAS)) {
    return { configurado: true, enHorario: false, horario };
  }
  try {
    const [dispositivos, posiciones] = await Promise.all([
      leerTraccar<Dispositivo[]>("/api/devices"),
      leerTraccar<Posicion[]>("/api/positions"),
    ]);
    return {
      configurado: true,
      enHorario: true,
      horario,
      ...ubicacionesPorTecnico(dispositivos, posiciones, tecnicos, ahora),
    };
  } catch (err) {
    console.error("[gps]", (err as Error).message);
    return {
      configurado: true,
      enHorario: true,
      horario,
      ubicaciones: [],
      sinSenal: [],
      error: "No pude leer el servidor de GPS.",
    };
  }
}
