import { describe, expect, it } from "vitest";
import { armarLote, elegidos } from "@/lib/reminder-approvals";

const cliente = (id: string) => ({ clientId: id, fullName: id, phone: "5511112222", nextTreatmentDate: null });

describe("recordatorios por autorizar", () => {
  it("numera la lista y no repite en 7 días lo que no se autorizó", () => {
    const uno = armarLote([cliente("a"), cliente("b")], {}, "2027-01-01");
    expect(uno.lote.items.map((i) => i.n)).toEqual([1, 2]);
    expect(armarLote([cliente("a"), cliente("c")], uno.preguntados, "2027-01-05").lote.items.map((i) => i.clientId)).toEqual(["c"]);
    expect(armarLote([cliente("a")], uno.preguntados, "2027-01-08").lote.items).toHaveLength(1);
  });

  it("manda todos o solo los números pedidos", () => {
    const { lote } = armarLote([cliente("a"), cliente("b"), cliente("c")], {}, "2027-01-01");
    expect(elegidos(lote)).toHaveLength(3);
    expect(elegidos(lote, [1, 3, 9]).map((i) => i.clientId)).toEqual(["a", "c"]);
  });
});
