import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { DEMO_COOKIE } from "@/lib/session-cookie";
import { grantRoles } from "@/server/auth";
import { getDb } from "@/server/db";
import { createDemoClinic } from "@/server/seed";

/**
 * Gives this visitor a private, seeded clinic and signs them in to it, then
 * sends them to /demo. Linked with plain <a> tags so it is never prefetched.
 */
export async function GET() {
  // Never prerender: this must run once per visitor, at request time.
  await connection();
  const slug = await createDemoClinic(getDb());
  await grantRoles(slug, ["desk", "doctor"]);
  (await cookies()).set(DEMO_COOKIE, slug, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 20,
  });
  redirect("/demo");
}
