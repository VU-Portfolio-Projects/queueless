import { describe, expect, it } from "vitest";
import { addGrant, hasRole, readGrants, signGrants } from "@/lib/session-cookie";

const SECRET = "test-secret-test-secret-test-secret-1234";

describe("staff cookie", () => {
  it("round-trips signed grants", async () => {
    const cookie = await signGrants({ "sri-sai": ["desk"] }, SECRET);
    const grants = await readGrants(cookie, SECRET);
    expect(hasRole(grants, "sri-sai", "desk")).toBe(true);
    expect(hasRole(grants, "sri-sai", "doctor")).toBe(false);
    expect(hasRole(grants, "other-clinic", "desk")).toBe(false);
  });

  it("rejects a tampered payload", async () => {
    const cookie = await signGrants({ "sri-sai": ["desk"] }, SECRET);
    const [, sig] = cookie.split(".");
    const forged = Buffer.from(
      JSON.stringify({ g: { "sri-sai": ["desk", "doctor"] }, exp: 9999999999 }),
    ).toString("base64url");
    expect(await readGrants(`${forged}.${sig}`, SECRET)).toEqual({});
  });

  it("rejects a cookie signed with another secret, and garbage", async () => {
    const cookie = await signGrants({ "sri-sai": ["desk"] }, "another-secret-another-secret-123456");
    expect(await readGrants(cookie, SECRET)).toEqual({});
    expect(await readGrants("not-a-cookie", SECRET)).toEqual({});
    expect(await readGrants(undefined, SECRET)).toEqual({});
  });

  it("keeps roles per clinic and caps how many clinics one cookie holds", () => {
    let g = addGrant({}, "a", ["desk"]);
    g = addGrant(g, "a", ["doctor"]);
    expect(g.a).toEqual(["desk", "doctor"]);
    for (const slug of ["b", "c", "d", "e"]) g = addGrant(g, slug, ["desk"]);
    expect(Object.keys(g)).toEqual(["b", "c", "d", "e"]);
  });
});
