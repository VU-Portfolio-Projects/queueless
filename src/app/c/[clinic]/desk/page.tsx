import type { Metadata } from "next";
import { Suspense } from "react";
import { DeskConsole } from "@/components/desk-console";
import { StaffFrame, StaffSkeleton } from "@/components/staff-frame";
import { staffPageState } from "@/server/pages";

export const metadata: Metadata = { title: "Front desk", robots: { index: false } };

async function Desk({ params }: { params: Promise<{ clinic: string }> }) {
  const state = await staffPageState((await params).clinic, "desk");
  return (
    <StaffFrame clinic={state.clinic} date={state.date} screen="desk">
      <DeskConsole initial={state} />
    </StaffFrame>
  );
}

export default function DeskPage({ params }: PageProps<"/c/[clinic]/desk">) {
  return (
    <Suspense fallback={<StaffSkeleton />}>
      <Desk params={params} />
    </Suspense>
  );
}
