import { z } from "zod";

const schema = z.object({
  // Signs the staff cookie. Set on Vercel with `vercel env add SESSION_SECRET <environment>`.
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  // Postgres connection string: Neon on Vercel, the local Docker database otherwise.
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "DATABASE_URL must be a postgres:// connection string"),
});

let cached: z.infer<typeof schema> | undefined;

/**
 * Validated environment. Read lazily (first request, not import time) so
 * `next build` can prerender static pages without production secrets.
 */
export function env(): z.infer<typeof schema> {
  if (cached) return cached;
  const parsed = schema.safeParse({
    SESSION_SECRET: process.env.SESSION_SECRET,
    DATABASE_URL: process.env.DATABASE_URL,
  });
  if (!parsed.success) {
    throw new Error(
      `Invalid environment: ${parsed.error.issues.map((i) => i.message).join("; ")}`,
    );
  }
  cached = parsed.data;
  return cached;
}
