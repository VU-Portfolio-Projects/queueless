import { z } from "zod";

const schema = z.object({
  // Signs the staff cookie. Set on Netlify with `netlify env:set SESSION_SECRET ... --secret`.
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
});

let cached: z.infer<typeof schema> | undefined;

/**
 * Validated environment. Read lazily (first request, not import time) so
 * `next build` can prerender static pages without production secrets.
 */
export function env(): z.infer<typeof schema> {
  if (cached) return cached;
  const parsed = schema.safeParse({ SESSION_SECRET: process.env.SESSION_SECRET });
  if (!parsed.success) {
    throw new Error(
      `Invalid environment: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
    );
  }
  cached = parsed.data;
  return cached;
}
