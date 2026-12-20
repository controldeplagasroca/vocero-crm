import { describe, expect, it } from "vitest";
import { prefillDesdeRecordatorio, tituloDeRecordatorio } from "@/lib/cita-prefill";

describe("recordatorios de la agenda", () => {
  it("el título es distintivo y corto", () => {
    expect(tituloDeRecordatorio("Malu", "cobrar\nsegunda línea")).toBe(
      "🔔 Recordatorio · Malu – cobrar"
    );
    expect(tituloDeRecordatorio("Malu", "x".repeat(400)).length).toBeLessThanOrEqual(200);
  });

  it("al confirmar como cita conserva fecha, hora y cliente", () => {
    const inicio = new Date(2026, 11, 22, 16, 30);
    const p = prefillDesdeRecordatorio({
      title: "🔔 Recordatorio · Malu – cobrar",
      description: "Teléfono: +52",
      start: inicio.toISOString(),
      contactId: "c1",
    });
    expect(p.title).toBe("Fumigación — Malu");
    expect(p.date).toBe("2026-12-22");
    expect(p.time).toBe("16:30");
    expect(p.contact?.id).toBe("c1");
  });
});
