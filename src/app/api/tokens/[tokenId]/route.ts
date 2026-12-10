import { publicIdSchema, versionQuerySchema } from "@/lib/schemas";
import { getDb } from "@/server/db";
import { findTokenClinic, loadPatientState, peekVersion } from "@/server/queue";

const noStore = { "Cache-Control": "no-store" };

/** One patient's live view. Carries their own token and counts, nobody else's details. */
export async function GET(request: Request, ctx: RouteContext<"/api/tokens/[tokenId]">) {
  const id = publicIdSchema.safeParse((await ctx.params).tokenId);
  const query = versionQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!id.success || !query.success) {
    return Response.json({ error: "Bad request" }, { status: 400, headers: noStore });
  }
  try {
    const db = getDb();
    const { v, d } = query.data;
    if (v !== undefined && d !== undefined) {
      const found = await findTokenClinic(db, id.data);
      if (!found) return Response.json({ error: "Token not found" }, { status: 404, headers: noStore });
      const peek = await peekVersion(db, found.slug);
      if (peek && peek.version === v && peek.date === d) {
        return Response.json({ version: v, unchanged: true }, { headers: noStore });
      }
    }
    const state = await loadPatientState(db, id.data);
    if (!state) return Response.json({ error: "Token not found" }, { status: 404, headers: noStore });
    return Response.json(state, { headers: noStore });
  } catch (err) {
    console.error("[queueless] token state failed", err);
    return Response.json({ error: "Server error" }, { status: 500, headers: noStore });
  }
}
