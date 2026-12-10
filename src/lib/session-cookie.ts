import { z } from "zod";
import { ROLES, type Role } from "./schemas";

// The staff cookie: a JSON payload plus an HMAC-SHA256 signature, both
// base64url. Uses Web Crypto only, so the same code runs in proxy.ts (which
// Netlify may run at the edge) and in Server Actions.

export const STAFF_COOKIE = "ql_staff";
export const DEMO_COOKIE = "ql_demo";
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 7;
const MAX_CLINICS = 4;

const payloadSchema = z.object({
  // clinic slug -> roles held there
  g: z.record(z.string(), z.array(z.enum(ROLES))),
  exp: z.number(),
});
export type StaffGrants = z.infer<typeof payloadSchema>["g"];

const encoder = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signGrants(grants: StaffGrants, secret: string): Promise<string> {
  const body = b64url(
    encoder.encode(
      JSON.stringify({ g: grants, exp: Math.floor(Date.now() / 1000) + COOKIE_MAX_AGE }),
    ),
  );
  const sig = await crypto.subtle.sign("HMAC", await key(secret), encoder.encode(body));
  return `${body}.${b64url(new Uint8Array(sig))}`;
}

export async function readGrants(
  cookie: string | undefined,
  secret: string,
): Promise<StaffGrants> {
  if (!cookie) return {};
  const [body, sig] = cookie.split(".");
  if (!body || !sig) return {};
  try {
    const ok = await crypto.subtle.verify(
      "HMAC",
      await key(secret),
      fromB64url(sig),
      encoder.encode(body),
    );
    if (!ok) return {};
    const parsed = payloadSchema.safeParse(
      JSON.parse(new TextDecoder().decode(fromB64url(body))),
    );
    if (!parsed.success || parsed.data.exp < Date.now() / 1000) return {};
    return parsed.data.g;
  } catch {
    return {};
  }
}

export function hasRole(grants: StaffGrants, clinic: string, role: Role): boolean {
  return grants[clinic]?.includes(role) ?? false;
}

/** Adds roles for a clinic, keeping only the most recent few clinics. */
export function addGrant(grants: StaffGrants, clinic: string, roles: Role[]): StaffGrants {
  const rest = Object.entries(grants).filter(([slug]) => slug !== clinic);
  const merged = [...new Set([...(grants[clinic] ?? []), ...roles])];
  return Object.fromEntries([...rest.slice(-(MAX_CLINICS - 1)), [clinic, merged]]);
}
