import { describe, expect, it } from "vitest";
import { opsPanelUrl } from "@/lib/ops-panel";
import { appNavGroups } from "@/lib/nav";

const hrefs = (ops: boolean) => appNavGroups({ ops }).flatMap((g) => g.items.map((i) => i.href));

describe("pestaña de ROCA OPS", () => {
  it("solo usa direcciones https", () => {
    expect(opsPanelUrl({ ROCA_OPS_BASE_URL: "http://ops:4000" })).toBeNull();
    expect(opsPanelUrl({ OPS_PANEL_URL: "https://ops.example.com/" })).toBe("https://ops.example.com");
    expect(opsPanelUrl({})).toBeNull();
  });

  it("sale en el menú solo si está configurada", () => {
    expect(hrefs(true)).toContain("/ops");
    expect(hrefs(false)).not.toContain("/ops");
  });
});
