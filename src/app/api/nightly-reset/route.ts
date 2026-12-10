import { handleSchedule } from "@vercel/schedules";
import { getDb } from "@/server/db";
import { resetDemoData } from "@/server/seed";

/**
 * Nightly reset, run by the Vercel schedule "nightly-reset" in vercel.json at
 * 02:00 India time. It has the `schedule/v1beta` trigger, so it is a private
 * function: only Vercel's scheduler can invoke it.
 *
 * Restores the shared sample clinic to its seeded morning and deletes per-visitor
 * demo clinics older than a day. Safe to run more than once.
 */
export const POST = handleSchedule(async (metadata) => {
  const result = await resetDemoData(getDb());
  console.log(
    `[queueless] ${metadata.name} ${metadata.executionId}: removed ${result.removedDemoClinics} demo clinics`,
  );
});
