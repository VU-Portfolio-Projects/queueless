import "server-only";
import { cookies } from "next/headers";
import { env } from "@/env";
import type { Role } from "@/lib/schemas";
import {
  COOKIE_MAX_AGE,
  STAFF_COOKIE,
  addGrant,
  hasRole,
  readGrants,
  signGrants,
  type StaffGrants,
} from "@/lib/session-cookie";

export async function getGrants(): Promise<StaffGrants> {
  const jar = await cookies();
  return readGrants(jar.get(STAFF_COOKIE)?.value, env().SESSION_SECRET);
}

export async function rolesFor(clinic: string): Promise<Role[]> {
  return (await getGrants())[clinic] ?? [];
}

export async function hasAnyRole(clinic: string, roles: readonly Role[]): Promise<boolean> {
  const grants = await getGrants();
  return roles.some((r) => hasRole(grants, clinic, r));
}

/** Adds roles to the signed, http-only staff cookie. Server Actions and route handlers only. */
export async function grantRoles(clinic: string, roles: Role[]): Promise<void> {
  const jar = await cookies();
  const next = addGrant(await getGrants(), clinic, roles);
  jar.set(STAFF_COOKIE, await signGrants(next, env().SESSION_SECRET), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(STAFF_COOKIE);
}
