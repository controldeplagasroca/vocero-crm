import { describe, expect, it } from "vitest";
import { MAX_ADJUNTOS, sumarAdjuntos } from "@/lib/adjuntos";

const archivo = (n: string) => new File(["x"], n, { lastModified: 1 });

describe("varios adjuntos", () => {
  it("acumula sin repetir", () => {
    const a = archivo("a.pdf");
    expect(sumarAdjuntos([a], [a, archivo("b.pdf")]).files.map((f) => f.name)).toEqual([
      "a.pdf",
      "b.pdf",
    ]);
  });

  it("respeta el tope y cuenta los que sobraron", () => {
    const muchos = Array.from({ length: MAX_ADJUNTOS + 2 }, (_, i) => archivo(`${i}.pdf`));
    const r = sumarAdjuntos([], muchos);
    expect(r.files).toHaveLength(MAX_ADJUNTOS);
    expect(r.sobraron).toBe(2);
  });
});
