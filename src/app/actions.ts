"use server";

import { redirect } from "next/navigation";
import type { z } from "zod";
import type { PatientState, StaffState } from "@/lib/queue-view";
import {
  breakSchema,
  issueSchema,
  publicIdSchema,
  sessionActionSchema,
  signInSchema,
  requeueSchema,
  tokenActionSchema,
  type ActionResult,
  type Role,
} from "@/lib/schemas";
import { grantRoles, hasAnyRole, signOut } from "@/server/auth";
import { getDb } from "@/server/db";
import {
  QueueError,
  callNext,
  closeSession,
  issueToken,
  loadPatientState,
  loadStaffState,
  requestBack,
  requeue,
  setAside,
  setBreak,
  startConsult,
  startNewSession,
} from "@/server/queue";

const DESK: readonly Role[] = ["desk"];
const DOCTOR: readonly Role[] = ["doctor"];
const STAFF: readonly Role[] = ["desk", "doctor"];

/**
 * Shared shape of every staff action: validate with Zod, check the signed
 * cookie for a role at this clinic, run the write, return the fresh queue so
 * the screen that acted updates without waiting for its next poll.
 */
async function staffAction<S extends z.ZodType<{ clinic: string }>>(
  schema: S,
  input: unknown,
  roles: readonly Role[],
  work: (data: z.output<S>) => Promise<void>,
): Promise<ActionResult<StaffState>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "That request was not valid." };
  }
  const data = parsed.data;
  if (!(await hasAnyRole(data.clinic, roles))) {
    return { ok: false, error: "You are signed out, or this role cannot do that. Sign in again." };
  }
  try {
    await work(data);
    const state = await loadStaffState(getDb(), data.clinic);
    if (!state) return { ok: false, error: "This clinic no longer exists." };
    return { ok: true, data: state };
  } catch (err) {
    if (err instanceof QueueError) return { ok: false, error: err.message };
    console.error("[queueless] action failed", err);
    return { ok: false, error: "Could not save that. Check the connection and try again." };
  }
}

export async function issueTokenAction(
  input: unknown,
): Promise<ActionResult<{ state: StaffState; publicId: string; number: number }>> {
  let issued: { publicId: string; number: number } | undefined;
  const res = await staffAction(issueSchema, input, DESK, async (d) => {
    issued = await issueToken(getDb(), d);
  });
  if (!res.ok) return res;
  if (!issued) return { ok: false, error: "Could not issue a token. Try again." };
  return { ok: true, data: { state: res.data, ...issued } };
}

export async function callNextAction(input: unknown) {
  return staffAction(sessionActionSchema, input, STAFF, (d) =>
    callNext(getDb(), d.clinic, d.sessionId),
  );
}

export async function skipAction(input: unknown) {
  return staffAction(tokenActionSchema, input, STAFF, (d) =>
    setAside(getDb(), d.clinic, d.sessionId, d.publicId, "skipped"),
  );
}

export async function noShowAction(input: unknown) {
  return staffAction(tokenActionSchema, input, STAFF, (d) =>
    setAside(getDb(), d.clinic, d.sessionId, d.publicId, "no_show"),
  );
}

export async function requeueAction(input: unknown) {
  return staffAction(requeueSchema, input, STAFF, (d) =>
    requeue(getDb(), d.clinic, d.sessionId, d.publicId, d.place),
  );
}

export async function startConsultAction(input: unknown) {
  return staffAction(tokenActionSchema, input, DOCTOR, (d) =>
    startConsult(getDb(), d.clinic, d.sessionId, d.publicId),
  );
}

export async function setBreakAction(input: unknown) {
  return staffAction(breakSchema, input, DOCTOR, (d) =>
    setBreak(getDb(), d.clinic, d.sessionId, d.onBreak),
  );
}

export async function closeSessionAction(input: unknown) {
  return staffAction(sessionActionSchema, input, DESK, (d) =>
    closeSession(getDb(), d.clinic, d.sessionId),
  );
}

export async function startNewSessionAction(input: unknown) {
  return staffAction(sessionActionSchema, input, DESK, (d) =>
    startNewSession(getDb(), d.clinic, d.sessionId),
  );
}

/** Public: the patient page's "Tell the desk you're back". */
export async function tellDeskBackAction(input: unknown): Promise<ActionResult<PatientState>> {
  const parsed = publicIdSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "This token link is not valid." };
  try {
    const db = getDb();
    await requestBack(db, parsed.data);
    const state = await loadPatientState(db, parsed.data);
    if (!state) return { ok: false, error: "This token link is not valid." };
    return { ok: true, data: state };
  } catch (err) {
    console.error("[queueless] tellDeskBack failed", err);
    return { ok: false, error: "Could not reach the clinic. Try again." };
  }
}

/** One-click demo sign-in. There are no accounts: the role is the whole identity. */
export async function signInAction(formData: FormData): Promise<void> {
  const parsed = signInSchema.safeParse({
    clinic: formData.get("clinic"),
    role: formData.get("role"),
  });
  if (!parsed.success) redirect("/signin");
  const { clinic, role } = parsed.data;
  await grantRoles(clinic, [role]);
  redirect(`/c/${clinic}/${role}`);
}

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/");
}
