import { getDb } from "../../src/server/db";
import { resetDemoData } from "../../src/server/seed";

// Runs every night at 02:00 India time (20:30 UTC). Restores the shared sample
// clinic to its seeded morning and deletes per-visitor demo clinics older than
// a day, so nobody lands on a queue someone else left in a mess.
export default async function nightlyReset(): Promise<Response> {
  const result = await resetDemoData(getDb());
  console.log(`[queueless] nightly reset done, removed ${result.removedDemoClinics} demo clinics`);
  return new Response("ok");
}

export const config = {
  schedule: "30 20 * * *",
};
