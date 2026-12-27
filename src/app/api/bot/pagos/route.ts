import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { requireBotKey } from "@/server/bot/auth";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  nombre: z.string().trim().min(2).max(150),
  pendiente: z.boolean().default(false),
  monto: z.number().positive().max(10_000_000).optional(),
  promesa: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/**
 * Fork ROCA — Un pago que el dueño dicta por WhatsApp. Las ventas viven en ROCA
 * OPS: aquí solo se le pasa (mismo secreto de servicio que Recordatorios).
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  const env = getEnv();
  if (!env.ROCA_OPS_BASE_URL || !env.REMINDERS_API_SECRET) {
    return apiError(503, "not_configured", "ROCA OPS no está configurado");
  }
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.response;

  let res: Response;
  try {
    res = await fetch(`${env.ROCA_OPS_BASE_URL}/api/v1/reports/owner-payment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Reminders-Secret": env.REMINDERS_API_SECRET,
      },
      body: JSON.stringify(body.data),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return apiError(502, "ops_sin_respuesta", "ROCA OPS no contestó");
  }
  if (!res.ok) return apiError(502, "ops_error", `ROCA OPS respondió ${res.status}`);
  return Response.json(await res.json());
}
