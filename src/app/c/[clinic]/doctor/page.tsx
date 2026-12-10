import type { Metadata } from "next";
import { Suspense } from "react";
import { DoctorConsole } from "@/components/doctor-console";
import { StaffFrame, StaffSkeleton } from "@/components/staff-frame";
import { staffPageState } from "@/server/pages";

export const metadata: Metadata = { title: "Doctor console", robots: { index: false } };

async function Doctor({ params }: { params: Promise<{ clinic: string }> }) {
  const state = await staffPageState((await params).clinic, "doctor");
  return (
    <StaffFrame clinic={state.clinic} date={state.date} screen="doctor">
      <DoctorConsole initial={state} />
    </StaffFrame>
  );
}

export default function DoctorPage({ params }: PageProps<"/c/[clinic]/doctor">) {
  return (
    <Suspense fallback={<StaffSkeleton />}>
      <Doctor params={params} />
    </Suspense>
  );
}
