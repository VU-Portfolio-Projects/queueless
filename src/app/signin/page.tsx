import type { Metadata } from "next";
import { Suspense } from "react";
import { signInAction } from "@/app/actions";
import { Wordmark } from "@/components/wordmark";
import { clinicSlugSchema } from "@/lib/schemas";
import { SHARED_CLINIC_SLUG } from "@/server/seed";

export const metadata: Metadata = { title: "Sign in" };

async function Choices({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const slug = clinicSlugSchema.safeParse(sp.clinic);
  const clinic = slug.success ? slug.data : SHARED_CLINIC_SLUG;
  const wanted = sp.role === "doctor" ? "doctor" : "desk";
  const choice = (role: "desk" | "doctor", title: string, detail: string) => (
    <form action={signInAction}>
      <input type="hidden" name="clinic" value={clinic} />
      <input type="hidden" name="role" value={role} />
      <button
        type="submit"
        className={`btn btn-big w-full flex-col items-start gap-0 py-4 text-left ${
          wanted === role ? "btn-red" : "btn-soft"
        }`}
      >
        <span>{title}</span>
        <span className="text-sm font-semibold opacity-85">{detail}</span>
      </button>
    </form>
  );
  return (
    <div className="grid gap-3">
      {choice("desk", "Continue as front desk", "Issue tokens, call patients, close the day")}
      {choice("doctor", "Continue as doctor", "Call next, skip, mark no-shows, take a break")}
      <p className="text-sm text-mute">
        Clinic: <span className="font-semibold text-ink">{clinic}</span>. The TV display and
        patient pages need no sign-in.
      </p>
    </div>
  );
}

export default function SignInPage({ searchParams }: PageProps<"/signin">) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-6">
      <Wordmark />
      <main id="main" className="mt-10 grid gap-6">
        <div>
          <h1 className="text-3xl">Sign in to the sample clinic</h1>
          <p className="mt-2 text-mute">
            There are no accounts or passwords in this demo. Pick a role and you&apos;re in.
          </p>
        </div>
        <Suspense
          fallback={
            <div className="grid gap-3" aria-busy="true">
              <div className="skeleton h-20" />
              <div className="skeleton h-20" />
            </div>
          }
        >
          <Choices searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
