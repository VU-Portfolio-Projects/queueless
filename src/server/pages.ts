import "server-only";
import { notFound, redirect } from "next/navigation";
import type { StaffState } from "@/lib/queue-view";
import { clinicSlugSchema, type Role } from "@/lib/schemas";
import { hasAnyRole } from "./auth";
import { getDb } from "./db";
import { loadStaffState } from "./queue";

/** Loads a clinic's queue for a staff page, or sends the visitor to sign in. */
export async function staffPageState(rawSlug: string, role: Role): Promise<StaffState> {
  const slug = clinicSlugSchema.safeParse(rawSlug);
  if (!slug.success) notFound();
  if (!(await hasAnyRole(slug.data, [role]))) {
    redirect(`/signin?clinic=${slug.data}&role=${role}`);
  }
  const state = await loadStaffState(getDb(), slug.data);
  if (!state) notFound();
  return state;
}
