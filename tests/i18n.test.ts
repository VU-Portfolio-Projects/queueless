import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { te } from "@/i18n/te";

describe("languages", () => {
  it("English and Telugu have the same keys in the same order", () => {
    expect(Object.keys(te)).toEqual(Object.keys(en));
  });
  it("every Telugu function takes the same arguments as its English partner", () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      const a = en[key];
      const b = te[key];
      expect(typeof b).toBe(typeof a);
      if (typeof a === "function" && typeof b === "function") expect(b.length).toBe(a.length);
    }
  });
});
