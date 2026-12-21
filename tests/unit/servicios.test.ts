import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "@/server/calendar";
import { armarTablero, siguienteFila, type FilaEstado } from "@/server/servicios";

const base: CalendarEvent = {
  id: "e1",
  title: "Cucaracha alemana",
  description: null,
  start: "2026-12-21T16:00:00Z",
  end: "2026-12-21T17:30:00Z",
  createdByNea: false,
  address: "Calle 1",
  contactId: null,
  clientName: "Ana",
  technicianIds: ["t1", "t2"],
  charge: "$1,200",
};

const fila = (over: Partial<FilaEstado>): FilaEstado => ({
  eventId: "e1",
  status: "en_curso",
  technicianName: "Alan",
  enRutaAt: null,
  llegadaAt: new Date("2026-12-21T16:05:00Z"),
  terminadoAt: null,
  lat: 19.4,
  lng: -99.1,
  updatedAt: new Date(),
  ...over,
});

function tablero(eventos: CalendarEvent[], estados: FilaEstado[], ahora: string) {
  return armarTablero({
    fecha: "2026-12-21",
    zona: "America/Mexico_City",
    eventos,
    estados,
    tecnicos: [
      { id: "t1", name: "Alan" },
      { id: "t2", name: "Jota" },
    ],
    contactos: new Map(),
    ahora: new Date(ahora),
  });
}

describe("Trabajo → Servicios", () => {
  it("cuenta por estado y deja fuera los recordatorios", () => {
    const t = tablero(
      [
        base,
        { ...base, id: "e2", start: "2026-12-21T19:00:00Z" },
        { ...base, id: "r", kind: "recordatorio" },
      ],
      [fila({})],
      "2026-12-21T16:30:00Z"
    );
    expect(t.resumen.total).toBe(2);
    expect(t.resumen.en_curso).toBe(1);
    expect(t.resumen.programado).toBe(1);
    expect(t.resumen.completitud).toBeNull();
    expect(t.servicios[0]!.tecnicos).toEqual(["Alan", "Jota"]);
    expect(t.servicios[0]!.ubicacion).toEqual({ lat: 19.4, lng: -99.1 });
  });

  it("marca el retraso de quien no ha llegado", () => {
    const t = tablero([base], [], "2026-12-21T17:15:00Z");
    expect(t.servicios[0]!.estado).toBe("programado");
    expect(t.servicios[0]!.retrasoMin).toBe(75);
    const enCurso = tablero([base], [fila({})], "2026-12-21T17:15:00Z");
    expect(enCurso.servicios[0]!.retrasoMin).toBeNull();
  });

  it("completitud: hechos entre cerrados", () => {
    const t = tablero(
      [base, { ...base, id: "e2" }],
      [fila({ status: "completado" }), fila({ eventId: "e2", status: "no_realizado" })],
      "2026-12-21T20:00:00Z"
    );
    expect(t.resumen.completitud).toBe(50);
  });

  it("los estados no se regresan, salvo a mano", () => {
    const ahora = new Date("2026-12-21T17:00:00Z");
    const actual = fila({ status: "completado", terminadoAt: ahora });
    expect(siguienteFila(actual, "en_ruta", ahora)).toBeNull();
    expect(siguienteFila(actual, "no_realizado", ahora)).toBeNull();
    expect(siguienteFila(actual, "en_curso", ahora, { manual: true })!.status).toBe("en_curso");
  });

  it("guarda la hora de cada paso y la ubicación de llegada", () => {
    const t0 = new Date("2026-12-21T15:30:00Z");
    const t1 = new Date("2026-12-21T16:00:00Z");
    const enRuta = siguienteFila(null, "en_ruta", t0)!;
    expect(enRuta.enRutaAt).toEqual(t0);
    const llego = siguienteFila(enRuta, "en_curso", t1, { lat: 19.4, lng: -99.1 })!;
    expect(llego).toMatchObject({ status: "en_curso", enRutaAt: t0, llegadaAt: t1, lat: 19.4 });
    const termino = siguienteFila(llego, "completado", new Date("2026-12-21T17:00:00Z"))!;
    expect(termino.llegadaAt).toEqual(t1);
    expect(termino.terminadoAt).toEqual(new Date("2026-12-21T17:00:00Z"));
  });
});
