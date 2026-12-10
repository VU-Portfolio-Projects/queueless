import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LiveDisplay } from "@/components/display-board";
import { toPublicState } from "@/lib/queue-view";
import { clinicSlugSchema } from "@/lib/schemas";
import { getDb } from "@/server/db";
import { loadStaffState } from "@/server/queue";

export const metadata: Metadata = { title: "Waiting-room display", robots: { index: false } };

async function Display({ params }: { params: Promise<{ clinic: string }> }) {
  // Request time only: the queue is live data (and `pg` reads the clock).
  await connection();
  const slug = clinicSlugSchema.safeParse((await params).clinic);
  if (!slug.success) notFound();
  const state = await loadStaffState(getDb(), slug.data);
  if (!state) notFound();
  // Only the numbers-only projection crosses to the browser.
  return <LiveDisplay initial={toPublicState(state)} />;
}

function DisplaySkeleton() {
  return (
    <div className="tv grid min-h-dvh gap-4 bg-tv p-6 md:grid-cols-2" aria-busy="true" aria-label="Loading the display">
      <div className="skeleton min-h-64" />
      <div className="skeleton min-h-64" />
    </div>
  );
}

export default function DisplayPage({ params }: PageProps<"/c/[clinic]/display">) {
  return (
    <Suspense fallback={<DisplaySkeleton />}>
      <Display params={params} />
    </Suspense>
  );
}
