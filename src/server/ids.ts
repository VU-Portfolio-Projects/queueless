import { randomBytes } from "node:crypto";

/** 128 bits of randomness, URL-safe (22 characters). Used for patient links. */
export function newPublicId(): string {
  return randomBytes(16).toString("base64url");
}
