import { z } from "zod";
import { REQUEUE_PLACES } from "./queue-view";

export const ROLES = ["desk", "doctor"] as const;
export type Role = (typeof ROLES)[number];

export const clinicSlugSchema = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const publicIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,40}$/);
export const uuidSchema = z.uuid();

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === "" ? null : s))
    .nullable()
    .optional()
    .transform((s) => s ?? null);

export const issueSchema = z.object({
  clinic: clinicSlugSchema,
  sessionId: uuidSchema,
  key: uuidSchema,
  name: optionalText(60),
  phone: optionalText(15).refine((p) => p === null || /^[0-9+ -]{6,15}$/.test(p), {
    message: "Phone should be 6 to 15 digits",
  }),
});

export const sessionActionSchema = z.object({
  clinic: clinicSlugSchema,
  sessionId: uuidSchema,
});

export const tokenActionSchema = z.object({
  clinic: clinicSlugSchema,
  sessionId: uuidSchema,
  publicId: publicIdSchema,
});

export const requeueSchema = tokenActionSchema.extend({ place: z.enum(REQUEUE_PLACES) });

export const breakSchema = sessionActionSchema.extend({ onBreak: z.boolean() });

export const signInSchema = z.object({
  clinic: clinicSlugSchema,
  role: z.enum(ROLES),
});

export const versionQuerySchema = z.object({
  v: z.coerce.number().int().min(0).optional(),
  d: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };
