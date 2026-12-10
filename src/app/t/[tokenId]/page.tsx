import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LivePatient } from "@/components/patient-view";
import { Wordmark } from "@/components/wordmark";
import { publicIdSchema } from "@/lib/schemas";
import { getDb } from "@/server/db";
import { findTokenClinic, loadPatientState } from "@/server/queue";

export async function generateMetadata({ params }: PageProps<"/t/[tokenId]">): Promise<Metadata> {
  await connection();
  const id = publicIdSchema.safeParse((await params).tokenId);
  const found = id.success ? await findTokenClinic(getDb(), id.data).catch(() => null) : null;
  if (!found) return { title: "Token not found", robots: { index: false } };
  const title = `Token ${found.number} at ${found.clinicName}`;
  return {
    title,
    description: "Follow your place in line. This page updates on its own.",
    robots: { index: false },
    openGraph: { title, description: "Live place in line, no app needed." },
  };
}

async function Patient({ params }: { params: Promise<{ tokenId: string }> }) {
  // Request time only: the queue is live data (and `pg` reads the clock).
  await connection();
  const id = publicIdSchema.safeParse((await params).tokenId);
  if (!id.success) notFound();
  const state = await loadPatientState(getDb(), id.data);
  if (!state) notFound();
  return <LivePatient initial={state} />;
}

function PatientSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-sm gap-4" aria-busy="true" aria-label="Loading your token">
      <div className="skeleton h-80" />
      <div className="skeleton h-16" />
    </div>
  );
}

export default function TokenPage({ params }: PageProps<"/t/[tokenId]">) {
  return (
    <div className="flex min-h-dvh flex-col bg-wash">
      <header className="mx-auto w-full max-w-sm px-4 py-3">
        <Wordmark />
      </header>
      <main id="main" className="flex-1 px-4 pb-10">
        <Suspense fallback={<PatientSkeleton />}>
          <Patient params={params} />
        </Suspense>
      </main>
    </div>
  );
}
