import { NextResponse, type NextRequest } from "next/server";
import { clinicSlugSchema, ROLES, type Role } from "@/lib/schemas";
import { DEMO_COOKIE, STAFF_COOKIE, hasRole, readGrants } from "@/lib/session-cookie";

/**
 * Staff routes need a role in the signed cookie; everything else is public.
 * This is the fast first check. The pages and every Server Action check the
 * cookie again, so nothing depends on this file alone.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/demo") {
    // First visit: go and get a private demo clinic.
    if (!request.cookies.get(DEMO_COOKIE)?.value) {
      return NextResponse.redirect(new URL("/demo/start", request.url));
    }
    return NextResponse.next();
  }

  const match = /^\/c\/([^/]+)\/(desk|doctor)\/?$/.exec(pathname);
  if (!match) return NextResponse.next();
  const slug = clinicSlugSchema.safeParse(match[1]);
  const role = match[2] as Role;
  if (!slug.success || !ROLES.includes(role)) return NextResponse.next();

  const secret = process.env.SESSION_SECRET;
  if (!secret) return NextResponse.next(); // The page's own check will handle it.
  const grants = await readGrants(request.cookies.get(STAFF_COOKIE)?.value, secret);
  if (hasRole(grants, slug.data, role)) return NextResponse.next();

  const signIn = new URL("/signin", request.url);
  signIn.searchParams.set("clinic", slug.data);
  signIn.searchParams.set("role", role);
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: ["/demo", "/c/:clinic/desk", "/c/:clinic/doctor"],
};
