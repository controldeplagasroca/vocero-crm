import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { ESTADOS_REPORTABLES, registrarEstado } from "@/server/servicios";

export const dynamic = "force-dynamic";

const schemaEstado = z.object({
  estado: z.enum(["programado", ...ESTADOS_REPORTABLES]),
});

/** Fork ROCA — Marcar a mano cómo va un servicio (corrige lo que el técnico no reportó). */
export const PATCH = withAuth(
  async (session, req: Request, ctx: { params: Promise<{ eventId: string }> }) => {
    const body = await parseBody(req, schemaEstado);
    if (!body.ok) return body.response;
    const { eventId } = await ctx.params;
    const estado = await registrarEstado(session.organizationId, {
      eventId,
      estado: body.data.estado,
      manual: true,
    });
    return Response.json({ estado });
  }
);
