import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({ NEA_BASE_URL: "https://nea.test/", NEA_API_SECRET: "s3creto" }),
}));

import { NeaError } from "@/server/nea-citas";
import { encolarPromocion, listarPromociones } from "@/server/nea-promociones";

const fetchMock = vi.fn();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => fetchMock.mockReset());

function responde(status: number, cuerpo: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(cuerpo), { status }));
}

describe("nea-promociones", () => {
  it("lista el catálogo mandando el secreto", async () => {
    responde(200, { activas: true, pausadas: false, promociones: [{ clave: "navidena", vigente: true }] });
    const r = await listarPromociones();
    expect(r.promociones[0]?.clave).toBe("navidena");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://nea.test/api/promociones");
    expect((init as RequestInit).headers).toMatchObject({ "x-vocero-secret": "s3creto" });
  });

  it("encola con la promoción y los destinatarios", async () => {
    responde(200, { promocion: "navidena", enCola: 2, yaEstaban: 0, saltados: [] });
    const r = await encolarPromocion("navidena", [{ nombre: "Ana", telefono: "5215512345678" }]);
    expect(r.enCola).toBe(2);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://nea.test/api/promociones/enviar");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      promocion: "navidena",
      destinatarios: [{ nombre: "Ana", telefono: "5215512345678" }],
    });
  });

  it("fuera de vigencia (409) llega con el motivo de Nea", async () => {
    responde(409, { error: "«Plantilla navideña» no está vigente" });
    await expect(encolarPromocion("navidena", [])).rejects.toMatchObject({
      status: 409,
      message: "«Plantilla navideña» no está vigente",
    });
  });

  it("un secreto mal puesto (401) se reporta como 502, no como sesión caída", async () => {
    responde(401, { error: "secreto inválido" });
    await expect(listarPromociones()).rejects.toMatchObject({ status: 502 });
  });

  it("si Nea no responde, NeaError 502", async () => {
    fetchMock.mockRejectedValueOnce(new Error("boom"));
    await expect(listarPromociones()).rejects.toBeInstanceOf(NeaError);
  });
});
