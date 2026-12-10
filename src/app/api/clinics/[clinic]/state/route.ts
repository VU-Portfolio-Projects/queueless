import { z } from "zod";
import { toPublicState } from "@/lib/queue-view";
import { clinicSlugSchema, versionQuerySchema } from "@/lib/schemas";
import { hasAnyRole } from "@/server/auth";
import { getDb } from "@/server/db";
import { loadStaffState, peekVersion } from "@/server/queue";

const querySchema = versionQuerySchema.extend({
  view: z.enum(["public", "staff"]).default("public"),
});

const noStore = { "Cache-Control": "no-store" };

/**
 * The polling endpoint. Clients send the version they already hold; if nothing
 * changed the answer is a few bytes. `view=staff` needs the staff cookie; the
 * public view carries numbers only.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/clinics/[clinic]/state">,
) {
  const slug = clinicSlugSchema.safeParse((await ctx.params).clinic);
  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!slug.success || !query.success) {
    return Response.json({ error: "Bad request" }, { status: 400, headers: noStore });
  }
  const { v, d, view } = query.data;
  try {
    if (view === "staff" && !(await hasAnyRole(slug.data, ["desk", "doctor"]))) {
      return Response.json({ error: "Sign in to see this queue" }, { status: 401, headers: noStore });
    }
    const db = getDb();
    if (v !== undefined && d !== undefined) {
      const peek = await peekVersion(db, slug.data);
      if (peek && peek.version === v && peek.date === d) {
        return Response.json({ version: v, unchanged: true }, { headers: noStore });
      }
    }
    const state = await loadStaffState(db, slug.data);
    if (!state) {
      return Response.json({ error: "Clinic not found" }, { status: 404, headers: noStore });
    }
    return Response.json(view === "staff" ? state : toPublicState(state), { headers: noStore });
  } catch (err) {
    console.error("[queueless] state failed", err);
    return Response.json({ error: "Server error" }, { status: 500, headers: noStore });
  }
}
