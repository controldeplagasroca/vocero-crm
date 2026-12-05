"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ListaPromociones } from "@/server/nea-promociones";

type Lista = ListaPromociones & { conectada: boolean };
type Resultado = { enCola: number; yaEstaban: number; saltados: string[]; omitidos: number };

/** Ventana «Enviar promoción»: elige la plantilla, muestra cómo la recibe el cliente y la pone en cola en Nea. */
export function SendPromotionDialog({
  contactIds,
  onClose,
  onSent,
}: {
  contactIds: string[];
  onClose: () => void;
  onSent: () => void;
}) {
  const [lista, setLista] = useState<Lista | null>(null);
  const [clave, setClave] = useState("");
  const [cargaError, setCargaError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/nea/promociones").catch(() => null);
      const data = (await res?.json().catch(() => null)) as (Lista & { error?: { message: string } }) | null;
      if (!res?.ok || !data) {
        setCargaError(data?.error?.message ?? "No se pudo cargar la lista de promociones");
        return;
      }
      setLista(data);
      const primera = data.promociones.find((p) => p.vigente) ?? data.promociones[0];
      if (primera) setClave(primera.clave);
    })();
  }, []);

  const elegida = lista?.promociones.find((p) => p.clave === clave);
  const puedeEnviar = !!elegida?.vigente && !!lista?.activas && !enviando && !resultado;

  async function enviar() {
    if (!elegida) return;
    setError(null);
    setEnviando(true);
    const res = await fetch("/api/nea/promociones/enviar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ promocion: elegida.clave, contactIds }),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as (Resultado & { error?: { message: string } }) | null;
    setEnviando(false);
    if (!res?.ok || !data) {
      setError(data?.error?.message ?? "No se pudo enviar la promoción");
      return;
    }
    setResultado(data);
    onSent();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-overlay p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Enviar promoción"
    >
      <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-lg border bg-card p-5 shadow-pop">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">Enviar promoción por WhatsApp</h3>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cerrar
          </Button>
        </div>

        {cargaError && <p className="mb-3 text-sm text-destructive">{cargaError}</p>}
        {error && <p className="mb-3 text-sm text-destructive">{error}</p>}

        {resultado ? (
          <div className="space-y-2 text-sm">
            <p>
              ✅ <strong>{resultado.enCola}</strong> contacto(s) en cola. Nea los envía de uno en uno, entre las 9 y las
              19 h, con un tope diario.
            </p>
            {resultado.yaEstaban > 0 && (
              <p className="text-xs text-muted-foreground">{resultado.yaEstaban} ya tenían esta promoción: no se repite.</p>
            )}
            {resultado.omitidos > 0 && (
              <p className="text-xs text-muted-foreground">
                {resultado.omitidos} contacto(s) sin teléfono o archivado(s) se omitieron.
              </p>
            )}
            {resultado.saltados.length > 0 && (
              <p className="text-xs text-muted-foreground">Se saltaron: {resultado.saltados.join("; ")}</p>
            )}
            <div className="flex justify-end pt-2">
              <Button onClick={onClose}>Listo</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {lista && !lista.conectada && (
              <p className="text-sm text-destructive">Nea no está conectada (NEA_BASE_URL / NEA_API_SECRET).</p>
            )}
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="promo-plantilla">
                Plantilla
              </label>
              <select
                id="promo-plantilla"
                value={clave}
                onChange={(e) => setClave(e.target.value)}
                disabled={!lista?.promociones.length}
                className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm"
              >
                {lista?.promociones.map((p) => (
                  <option key={p.clave} value={p.clave}>
                    {p.nombre}
                    {p.vigente ? "" : " (fuera de vigencia)"}
                  </option>
                ))}
              </select>
            </div>

            {elegida && (
              <>
                <p className="text-xs text-muted-foreground">
                  Vigente del {elegida.vigenteDesde} al {elegida.vigenteHasta}. Así la recibe el cliente:
                </p>
                <pre className="whitespace-pre-wrap rounded-md bg-secondary/50 p-3 font-sans text-[13px]">
                  {elegida.texto.replace("[nombre]", "Nombre del contacto")}
                </pre>
                {!elegida.vigente && <p className="text-sm text-destructive">Esta promoción no está vigente hoy.</p>}
              </>
            )}
            {lista && lista.conectada && !lista.activas && (
              <p className="text-sm text-destructive">Las promociones están apagadas en Nea.</p>
            )}
            {lista?.pausadas && (
              <p className="text-xs text-muted-foreground">⏸️ Los envíos están pausados en Nea: quedarán en cola.</p>
            )}

            <p className="text-xs text-muted-foreground">
              Se enviará a <strong>{contactIds.length}</strong> contacto(s). Nunca se repite una promoción al mismo cliente
              y se respeta la lista de «no contactar».
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancelar
              </Button>
              <Button disabled={!puedeEnviar} onClick={() => void enviar()}>
                {enviando ? "Enviando…" : `Enviar a ${contactIds.length}`}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
