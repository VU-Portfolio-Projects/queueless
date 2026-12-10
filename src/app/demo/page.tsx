import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DemoStage } from "@/components/demo-stage";
import { Wordmark } from "@/components/wordmark";
import { clinicSlugSchema } from "@/lib/schemas";
import { DEMO_COOKIE } from "@/lib/session-cookie";
import { hasAnyRole } from "@/server/auth";
import { getDb } from "@/server/db";
import { loadStaffState } from "@/server/queue";

export const metadata: Metadata = {
  title: "Demo: one clinic, three screens",
  description: "Issue a token and call the next patient. The desk, the TV and the patient's phone change together.",
};

async function Stage() {
  const slug = clinicSlugSchema.safeParse((await cookies()).get(DEMO_COOKIE)?.value);
  // No demo clinic yet, it was cleaned up overnight, or the sign-in expired: get a fresh one.
  if (!slug.success || !(await hasAnyRole(slug.data, ["desk"]))) redirect("/demo/start");
  const state = await loadStaffState(getDb(), slug.data);
  if (!state) redirect("/demo/start");
  return <DemoStage initial={state} />;
}

function StageSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-3" aria-busy="true" aria-label="Setting up your demo clinic">
      <div className="skeleton h-[32rem]" />
      <div className="skeleton h-[32rem]" />
      <div className="skeleton h-[32rem]" />
    </div>
  );
}

export default function DemoPage() {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3 py-3">
        <Wordmark />
        <a href="/demo/start" className="btn btn-soft btn-small">
          Reset this demo
        </a>
      </header>
      <main id="main">
        <div className="mb-6 max-w-3xl">
          <h1 className="text-3xl sm:text-4xl">One clinic, three screens</h1>
          <p className="mt-2 text-mute">
            This sample clinic is yours alone. Press <strong className="text-ink">Issue token</strong>, then{" "}
            <strong className="text-ink">Call next</strong>, and watch the TV and the phone follow. Scan the
            slip&apos;s QR code to open the patient page on a real phone.
          </p>
        </div>
        <Suspense fallback={<StageSkeleton />}>
          <Stage />
        </Suspense>
      </main>
    </div>
  );
}
