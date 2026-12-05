import { describe, expect, it } from "vitest";
import { buscarTecnico } from "@/lib/technician-match";
import type { CalendarEvent } from "@/server/calendar";
import { eventosEspejo } from "@/server/technician-calendars";

const cita: CalendarEvent = {
  id: "abc",
  title: "Cucarachas — Ana",
  description: null,
  start: "2026-12-12T16:00:00Z",
  end: "2026-12-12T17:00:00Z",
  createdByNea: false,
  address: "Calle 1",
  contactId: null,
  clientName: "Ana",
  technicianIds: ["t1"],
  charge: "$1,200 MXN + IVA",
};

describe("calendario del técnico", () => {
  it("copia solo sus citas, con id válido para Google", () => {
    const [espejo] = eventosEspejo([cita], "t1");
    expect(espejo!.id).toMatch(/^[a-v0-9]{40}$/);
    expect(espejo!.description).toContain("Cobro al cliente: $1,200 MXN + IVA");
    expect(eventosEspejo([cita], "t2")).toEqual([]);
  });

  it("cambia la huella cuando cambia la cita", () => {
    const movida = { ...cita, start: "2026-12-12T18:00:00Z" };
    expect(eventosEspejo([movida], "t1")[0]!.hash).not.toBe(eventosEspejo([cita], "t1")[0]!.hash);
  });
});

describe("buscarTecnico", () => {
  const lista = [{ name: "Alan Hernandez" }, { name: "Jota" }];
  it("acepta el primer nombre y acentos", () => {
    expect(buscarTecnico(lista, "alán")?.name).toBe("Alan Hernandez");
    expect(buscarTecnico(lista, "JOTA")?.name).toBe("Jota");
    expect(buscarTecnico(lista, "pedro")).toBeNull();
  });
});
