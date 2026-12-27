import { notFound } from "next/navigation";
import { opsPanelUrl } from "@/lib/ops-panel";

export const dynamic = "force-dynamic";

/** Fork ROCA — ROCA OPS dentro de Vocero. OPS pide su propio inicio de sesión. */
export default function OpsPage() {
  const url = opsPanelUrl();
  if (!url) notFound();
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-2 text-xs text-text-3">
        <span>ROCA OPS</span>
        <a href={url} target="_blank" rel="noreferrer" className="underline">
          Abrir en otra pestaña
        </a>
      </div>
      <iframe src={url} title="ROCA OPS" allow="web-share; clipboard-write" className="min-h-0 w-full flex-1 border-0" />
    </div>
  );
}
