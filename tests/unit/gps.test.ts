import { describe, expect, it } from "vitest";
import {
  dentroDeHorario,
  diasPermitidos,
  ubicacionesPorTecnico,
} from "@/server/gps";

const ZONA = "America/Mexico_City";

describe("mapa de técnicos", () => {
  it("solo enseña ubicaciones en horario y días de trabajo", () => {
    // Lunes 21 dic 2026, 10:00 en CDMX = 16:00 UTC.
    expect(
      dentroDeHorario(
        new Date("2026-12-21T16:00:00Z"),
        ZONA,
        "07:00-21:00",
        "1-6",
      ),
    ).toBe(true);
    // Lunes 22:00 CDMX: fuera de horario.
    expect(
      dentroDeHorario(
        new Date("2026-12-22T04:00:00Z"),
        ZONA,
        "07:00-21:00",
        "1-6",
      ),
    ).toBe(false);
    // Domingo 20 dic 10:00 CDMX: fuera de días.
    expect(
      dentroDeHorario(
        new Date("2026-12-20T16:00:00Z"),
        ZONA,
        "07:00-21:00",
        "1-6",
      ),
    ).toBe(false);
    expect([...diasPermitidos("1-5,7")]).toEqual([1, 2, 3, 4, 5, 7]);
  });

  it("liga el dispositivo al técnico por nombre y deja fuera lo viejo o ajeno", () => {
    const ahora = new Date("2026-12-21T16:00:00Z");
    const { ubicaciones, sinSenal } = ubicacionesPorTecnico(
      [
        { id: 1, name: "Alan" },
        { id: 2, name: "jota" },
        { id: 3, name: "Teléfono de alguien" },
      ],
      [
        {
          deviceId: 1,
          latitude: 19.4,
          longitude: -99.1,
          speed: 10,
          fixTime: "2026-12-21T15:58:00Z",
          attributes: { batteryLevel: 80 },
        },
        {
          deviceId: 2,
          latitude: 19.3,
          longitude: -99.2,
          fixTime: "2026-12-21T12:00:00Z",
        },
        {
          deviceId: 3,
          latitude: 19.5,
          longitude: -99.0,
          fixTime: "2026-12-21T15:59:00Z",
        },
      ],
      [{ name: "Alan Hernández" }, { name: "Jota" }],
      ahora,
    );
    expect(ubicaciones).toEqual([
      {
        tecnico: "Alan Hernández",
        lat: 19.4,
        lng: -99.1,
        velocidadKmh: 19,
        fecha: "2026-12-21T15:58:00Z",
        minutos: 2,
        bateria: 80,
      },
    ]);
    expect(sinSenal).toEqual(["Jota"]);
  });
});
