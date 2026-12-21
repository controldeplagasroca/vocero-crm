"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  ChevronLeft,
  ChevronRight,
  List,
  Map as MapIcon,
  MapPin,
  MapPinned,
  RefreshCw,
  Search,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Fork ROCA — Trabajo → Servicios («Centro de Comando»): cada servicio del día,
 * en qué va y quién lo lleva. Los técnicos reportan por WhatsApp a Nea; aquí se
 * ve sin marcarle a nadie, y se corrige a mano si alguien no reportó.
 */

type Estado =
  | "programado"
  | "en_ruta"
  | "en_curso"
  | "completado"
  | "no_realizado";

type Servicio = {
  id: string;
  titulo: string;
  inicio: string;
  fin: string;
  cliente: string | null;
  direccion: string | null;
  cobro: string | null;
  tecnicos: string[];
  estado: Estado;
  retrasoMin: number | null;
  enRutaEn: string | null;
  llegadaEn: string | null;
  terminadoEn: string | null;
  ubicacion: { lat: number; lng: number } | null;
};

type Tablero = {
  fecha: string;
  zona: string;
  resumen: Record<Estado | "total", number> & { completitud: number | null };
  servicios: Servicio[];
};

const ETIQUETA: Record<Estado, string> = {
  programado: "Programado",
  en_ruta: "En ruta",
  en_curso: "En curso",
  completado: "Completado",
  no_realizado: "No realizado",
};

const VARIANTE: Record<
  Estado,
  "secondary" | "default" | "warning" | "success" | "destructive"
> = {
  programado: "secondary",
  en_ruta: "default",
  en_curso: "warning",
  completado: "success",
  no_realizado: "destructive",
};

const BORDE: Record<Estado, string> = {
  programado: "border-l-text-3",
  en_ruta: "border-l-brand",
  en_curso: "border-l-warning-text",
  completado: "border-l-success-text",
  no_realizado: "border-l-danger-text",
};

const FILTROS: ("todos" | Estado)[] = [
  "todos",
  "programado",
  "en_ruta",
  "en_curso",
  "completado",
  "no_realizado",
];

const REFRESCO_MS = 60_000;

// Leaflet solo existe en el navegador, y solo se baja si alguien abre el mapa.
const TecnicosMap = dynamic(
  () => import("@/components/services/tecnicos-map").then((m) => m.TecnicosMap),
  {
    ssr: false,
    loading: () => <p className="text-sm text-text-3">Cargando mapa…</p>,
  },
);

function duracion(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function minutosDesde(iso: string, ahora: number): number {
  return Math.max(0, Math.floor((ahora - Date.parse(iso)) / 60_000));
}

function sumarDias(fecha: string, dias: number): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export function ServicesClient() {
  const [fecha, setFecha] = useState<string | null>(null);
  const [data, setData] = useState<Tablero | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noConfigurado, setNoConfigurado] = useState(false);
  const [filtro, setFiltro] = useState<"todos" | Estado>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [ahora, setAhora] = useState(() => Date.now());
  const [cargando, setCargando] = useState(false);
  const [vista, setVista] = useState<"lista" | "mapa">("lista");
  const [hayGps, setHayGps] = useState(false);

  useEffect(() => {
    void fetch("/api/gps")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { configurado?: boolean } | null) =>
        setHayGps(Boolean(d?.configurado)),
      )
      .catch(() => setHayGps(false));
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    const res = await fetch(
      `/api/servicios${fecha ? `?fecha=${fecha}` : ""}`,
    ).catch(() => null);
    setCargando(false);
    setAhora(Date.now());
    if (!res) return setError("No se pudo conectar con el servidor.");
    if (res.status === 503) return setNoConfigurado(true);
    if (!res.ok) return setError("No se pudieron cargar los servicios.");
    setError(null);
    setData((await res.json()) as Tablero);
  }, [fecha]);

  useEffect(() => {
    void cargar();
    const id = setInterval(() => void cargar(), REFRESCO_MS);
    return () => clearInterval(id);
  }, [cargar]);

  async function marcar(servicio: Servicio, estado: Estado) {
    const res = await fetch(
      `/api/servicios/${encodeURIComponent(servicio.id)}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ estado }),
      },
    ).catch(() => null);
    if (!res?.ok) setError("No se pudo cambiar el estado.");
    await cargar();
  }

  const fmtHora = useMemo(
    () =>
      new Intl.DateTimeFormat("es-MX", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: data?.zona,
      }),
    [data?.zona],
  );
  const fmtDia = useMemo(
    () =>
      new Intl.DateTimeFormat("es-MX", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
    [],
  );

  const visibles = useMemo(() => {
    if (!data) return [];
    const q = busqueda.trim().toLowerCase();
    return data.servicios.filter(
      (s) =>
        (filtro === "todos" || s.estado === filtro) &&
        (!q ||
          [s.titulo, s.cliente, s.direccion, ...s.tecnicos]
            .filter(Boolean)
            .some((t) => t!.toLowerCase().includes(q))),
    );
  }, [data, filtro, busqueda]);

  if (noConfigurado) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <MapPinned className="h-10 w-10 text-text-3" strokeWidth={1.5} />
        <h1 className="text-lg font-semibold">Servicios sin configurar</h1>
        <p className="max-w-md text-sm text-text-3">
          Esta pantalla lee la agenda de Agendamiento: falta conectar Google
          Calendar.
        </p>
      </div>
    );
  }

  const kpis: { clave: Estado | "total" | "completitud"; texto: string }[] = [
    { clave: "total", texto: "Total del día" },
    { clave: "programado", texto: "Programados" },
    { clave: "en_ruta", texto: "En ruta" },
    { clave: "en_curso", texto: "En curso" },
    { clave: "completado", texto: "Completados" },
    { clave: "no_realizado", texto: "No realizados" },
    { clave: "completitud", texto: "Completitud" },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold">Centro de Comando</h1>
          <p className="text-xs capitalize text-text-3">
            {data
              ? fmtDia.format(new Date(`${data.fecha}T12:00:00Z`))
              : "Cargando…"}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {hayGps && (
            <div className="mr-2 flex rounded-md border p-0.5">
              {(["lista", "mapa"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVista(v)}
                  className={cn(
                    "flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold",
                    vista === v
                      ? "bg-brand text-brand-fg"
                      : "text-text-2 hover:bg-accent",
                  )}
                >
                  {v === "lista" ? (
                    <List className="h-3.5 w-3.5" />
                  ) : (
                    <MapIcon className="h-3.5 w-3.5" />
                  )}
                  {v === "lista" ? "Servicios" : "Mapa"}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            aria-label="Día anterior"
            onClick={() => data && setFecha(sumarDias(data.fecha, -1))}
            className="rounded-md border p-1.5 hover:bg-accent"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setFecha(null)}
            className="rounded-md border px-3 py-1 text-xs font-semibold hover:bg-accent"
          >
            Hoy
          </button>
          <button
            type="button"
            aria-label="Día siguiente"
            onClick={() => data && setFecha(sumarDias(data.fecha, 1))}
            className="rounded-md border p-1.5 hover:bg-accent"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Actualizar"
            onClick={() => void cargar()}
            className="ml-2 rounded-md border p-1.5 hover:bg-accent"
          >
            <RefreshCw className={cn("h-4 w-4", cargando && "animate-spin")} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
        {error && <p className="text-sm text-danger-text">{error}</p>}

        {data && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {kpis.map((k) => (
              <div
                key={k.clave}
                className="rounded-lg border bg-card px-3 py-2 text-center"
              >
                <div className="text-xl font-bold">
                  {k.clave === "completitud"
                    ? data.resumen.completitud == null
                      ? "—"
                      : `${data.resumen.completitud}%`
                    : data.resumen[k.clave]}
                </div>
                <div className="text-[11px] uppercase tracking-wide text-text-3">
                  {k.texto}
                </div>
              </div>
            ))}
          </div>
        )}

        {vista === "mapa" && <TecnicosMap />}

        {vista === "lista" && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-md border bg-card px-2">
                <Search className="h-4 w-4 text-text-3" />
                <input
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar servicio, cliente, técnico…"
                  className="h-9 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
              {FILTROS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFiltro(f)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                    filtro === f
                      ? "border-transparent bg-brand text-brand-fg"
                      : "text-text-2 hover:bg-accent",
                  )}
                >
                  {f === "todos" ? "Todos" : ETIQUETA[f]}
                </button>
              ))}
            </div>

            {data && visibles.length === 0 && (
              <p className="text-sm text-text-3">
                No hay servicios{" "}
                {filtro === "todos" ? "este día" : "con ese estado"}.
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {visibles.map((s) => (
                <div
                  key={s.id}
                  className={cn(
                    "space-y-1.5 rounded-lg border border-l-4 bg-card p-3 text-sm",
                    BORDE[s.estado],
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold leading-tight">
                      {s.titulo}
                    </span>
                    <Badge variant={VARIANTE[s.estado]} className="shrink-0">
                      {ETIQUETA[s.estado]}
                    </Badge>
                  </div>
                  {s.cliente && <div className="text-text-2">{s.cliente}</div>}
                  {s.direccion && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.direccion)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start gap-1 text-xs text-text-3 hover:underline"
                    >
                      <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                      {s.direccion}
                    </a>
                  )}
                  <div className="text-xs text-text-3">
                    {fmtHora.format(new Date(s.inicio))} –{" "}
                    {fmtHora.format(new Date(s.fin))}
                    {s.cobro ? ` · ${s.cobro}` : ""}
                  </div>
                  <Progreso s={s} ahora={ahora} fmtHora={fmtHora} />
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="flex items-center gap-1 text-xs text-text-2">
                      <User className="h-3 w-3" />
                      {s.tecnicos.length
                        ? s.tecnicos.join(", ")
                        : "Sin técnico"}
                    </span>
                    <select
                      aria-label="Cambiar estado"
                      value={s.estado}
                      onChange={(e) => void marcar(s, e.target.value as Estado)}
                      className="h-7 rounded-md border border-input bg-card px-1 text-xs"
                    >
                      {(Object.keys(ETIQUETA) as Estado[]).map((e) => (
                        <option key={e} value={e}>
                          {ETIQUETA[e]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        <p className="pt-2 text-xs text-text-3">
          Los técnicos reportan por WhatsApp al número de ROCA: «voy en camino»,
          «llegué» (o su ubicación), «terminé» o «no se pudo». Se actualiza cada
          minuto.
        </p>
      </div>
    </div>
  );
}

function Progreso({
  s,
  ahora,
  fmtHora,
}: {
  s: Servicio;
  ahora: number;
  fmtHora: Intl.DateTimeFormat;
}) {
  let texto: string | null = null;
  let clase = "text-text-2";
  if (s.estado === "en_curso" && s.llegadaEn) {
    texto = `En servicio (${duracion(minutosDesde(s.llegadaEn, ahora))})`;
    clase = "text-warning-text";
  } else if (s.estado === "en_ruta") {
    texto = s.retrasoMin
      ? `En ruta · debió llegar (${duracion(s.retrasoMin)})`
      : `En ruta${s.enRutaEn ? ` desde ${fmtHora.format(new Date(s.enRutaEn))}` : ""}`;
    clase = s.retrasoMin ? "text-danger-text" : "text-brand";
  } else if (s.estado === "programado" && s.retrasoMin) {
    texto = `Sin reporte · debió llegar (${duracion(s.retrasoMin)})`;
    clase = "text-danger-text";
  } else if (s.estado === "completado" && s.terminadoEn) {
    const tardo =
      s.llegadaEn != null
        ? ` · ${duracion(Math.max(0, Math.floor((Date.parse(s.terminadoEn) - Date.parse(s.llegadaEn)) / 60_000)))}`
        : "";
    texto = `Terminó ${fmtHora.format(new Date(s.terminadoEn))}${tardo}`;
    clase = "text-success-text";
  }
  if (!texto && !s.ubicacion) return null;
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 text-xs font-medium",
        clase,
      )}
    >
      <span>{texto}</span>
      {s.ubicacion && (
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${s.ubicacion.lat},${s.ubicacion.lng}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1 text-text-3 hover:underline"
        >
          <MapPinned className="h-3 w-3" />
          Llegada
        </a>
      )}
    </div>
  );
}
