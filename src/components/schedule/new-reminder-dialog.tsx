"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { tituloDeRecordatorio } from "@/lib/cita-prefill";

const dos = (n: number) => String(n).padStart(2, "0");

/** Aviso propio del equipo sobre un contacto. Va al mismo Google Calendar que
 * las citas, marcado «disponible»: se ve en la Agenda pero no ocupa horario. */
export function NewReminderDialog({
  contact,
  onClose,
  onCreated,
}: {
  contact: { id: string; name: string; phone: string | null };
  onClose: () => void;
  onCreated: () => void;
}) {
  const manana = new Date(Date.now() + 24 * 3_600_000);
  const [date, setDate] = useState(
    `${manana.getFullYear()}-${dos(manana.getMonth() + 1)}-${dos(manana.getDate())}`
  );
  const [time, setTime] = useState("10:00");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    setSaving(true);
    setError(null);
    const start = new Date(`${date}T${time}:00`);
    const detalle = [contact.phone ? `Teléfono: +${contact.phone}` : "", note.trim()]
      .filter(Boolean)
      .join("\n");
    const res = await fetch("/api/schedule/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "recordatorio",
        title: tituloDeRecordatorio(contact.name, note),
        description: detalle || undefined,
        start: start.toISOString(),
        end: new Date(start.getTime() + 15 * 60_000).toISOString(),
        contactId: contact.id,
      }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "No se pudo guardar el recordatorio");
      return;
    }
    onCreated();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-overlay p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Nuevo recordatorio"
        className="w-full max-w-sm rounded-lg border-2 border-dashed border-warning-soft bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-1 font-semibold">🔔 Recordatorio · {contact.name}</h3>
        <p className="mb-4 text-xs text-text-3">
          Solo para ti: no le escribe al cliente ni ocupa horario de citas.
        </p>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="nr-date">Fecha</Label>
              <Input id="nr-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nr-time">Hora</Label>
              <Input id="nr-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nr-note">¿Qué hay que recordar?</Label>
            <Textarea
              id="nr-note"
              rows={3}
              maxLength={1500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Cobrar, llamar, confirmar costo…"
            />
          </div>
        </div>
        {error && <p className="mt-3 text-xs text-danger-text">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!date || !time || saving} onClick={() => void guardar()}>
            {saving ? "Guardando…" : "Guardar recordatorio"}
          </Button>
        </div>
      </div>
    </div>
  );
}
