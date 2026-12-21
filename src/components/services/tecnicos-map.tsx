"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import "leaflet/dist/leaflet.css";
import { Battery, Navigation, WifiOff } from "lucide-react";

/**
 * Fork ROCA — Mapa en vivo de los técnicos (Trabajo → Servicios). Lee GET /api/gps
 * cada 30 s mientras está abierto. Mapa de OpenStreetMap con Leaflet.
 */

type Ubicacion = {
  tecnico: string;
  lat: number;
  lng: number;
  velocidadKmh: number;
  fecha: string;
  minutos: number;
  bateria: number | null;
};

type Mapa =
  | { configurado: false }
  | { configurado: true; enHorario: false; horario: string }
  | {
      configurado: true;
      enHorario: true;
      horario: string;
      ubicaciones: Ubicacion[];
      sinSenal: string[];
      error?: string;
    };

const REFRESCO_MS = 30_000;
/** Centro de la CDMX, para cuando aún no hay nadie en el mapa. */
const CENTRO: [number, number] = [19.4326, -99.1332];
const COLORES = [
  "#0d5bff",
  "#e8590c",
  "#2f9e44",
  "#ae3ec9",
  "#e03131",
  "#1098ad",
];

function hace(min: number): string {
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h ${min % 60} min`;
}

export function TecnicosMap() {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<LeafletMap | null>(null);
  const capa = useRef<LayerGroup | null>(null);
  const encuadrado = useRef(false);
  const [data, setData] = useState<Mapa | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    let vivo = true;
    async function cargar() {
      const res = await fetch("/api/gps").catch(() => null);
      if (!vivo || !res?.ok) return;
      setData((await res.json()) as Mapa);
    }
    void cargar();
    const id = setInterval(() => void cargar(), REFRESCO_MS);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, []);

  // Leaflet toca `window`: se carga solo en el navegador.
  useEffect(() => {
    let cancelado = false;
    void import("leaflet").then((L) => {
      if (cancelado || !contenedor.current || mapa.current) return;
      mapa.current = L.map(contenedor.current).setView(CENTRO, 11);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      }).addTo(mapa.current);
      capa.current = L.layerGroup().addTo(mapa.current);
      setListo(true);
    });
    return () => {
      cancelado = true;
      mapa.current?.remove();
      mapa.current = null;
    };
  }, []);

  const ubicaciones = useMemo(
    () => (data && data.configurado && data.enHorario ? data.ubicaciones : []),
    [data],
  );

  useEffect(() => {
    void import("leaflet").then((L) => {
      if (!mapa.current || !capa.current) return;
      capa.current.clearLayers();
      ubicaciones.forEach((u, i) => {
        L.circleMarker([u.lat, u.lng], {
          radius: 10,
          color: "#fff",
          weight: 2,
          fillColor: COLORES[i % COLORES.length],
          fillOpacity: 0.95,
        })
          .bindTooltip(`${u.tecnico} · ${hace(u.minutos)}`, {
            permanent: true,
            direction: "top",
          })
          .addTo(capa.current!);
      });
      if (ubicaciones.length && !encuadrado.current) {
        encuadrado.current = true;
        mapa.current.fitBounds(
          L.latLngBounds(
            ubicaciones.map((u) => [u.lat, u.lng] as [number, number]),
          ),
          { padding: [40, 40], maxZoom: 14 },
        );
      }
    });
  }, [ubicaciones, listo]);

  return (
    <div className="space-y-2">
      <div
        ref={contenedor}
        className="h-[420px] w-full overflow-hidden rounded-lg border"
      />
      {data && data.configurado && !data.enHorario && (
        <p className="text-sm text-text-3">
          Fuera del horario de trabajo ({data.horario}): no se muestra la
          ubicación de nadie.
        </p>
      )}
      {data && data.configurado && data.enHorario && (
        <div className="flex flex-wrap gap-2 text-xs">
          {data.error && <span className="text-danger-text">{data.error}</span>}
          {data.ubicaciones.map((u, i) => (
            <span
              key={u.tecnico}
              className="flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: COLORES[i % COLORES.length] }}
              />
              <span className="font-semibold">{u.tecnico}</span>
              <span className="text-text-3">{hace(u.minutos)}</span>
              {u.velocidadKmh > 3 && (
                <span className="flex items-center gap-0.5 text-text-3">
                  <Navigation className="h-3 w-3" />
                  {u.velocidadKmh} km/h
                </span>
              )}
              {u.bateria != null && (
                <span className="flex items-center gap-0.5 text-text-3">
                  <Battery className="h-3 w-3" />
                  {Math.round(u.bateria)}%
                </span>
              )}
            </span>
          ))}
          {data.sinSenal.map((n) => (
            <span
              key={n}
              className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-text-3"
            >
              <WifiOff className="h-3 w-3" />
              {n} sin señal
            </span>
          ))}
          {!data.error && !data.ubicaciones.length && !data.sinSenal.length && (
            <span className="text-text-3">
              Ningún técnico manda su ubicación todavía. El dispositivo en
              Traccar debe llamarse igual que el técnico en Vocero.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
