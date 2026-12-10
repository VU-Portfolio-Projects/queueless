import Link from "next/link";
import { signOutAction } from "@/app/actions";
import { longDate } from "@/lib/format";
import { Wordmark } from "./wordmark";

/** Header shared by the desk and doctor screens. */
export function StaffFrame({
  clinic,
  date,
  screen,
  children,
}: {
  clinic: { name: string; slug: string };
  date: string;
  screen: "desk" | "doctor";
  children: React.ReactNode;
}) {
  const tab = (href: string, label: string, current: boolean) => (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`rounded-lg px-3 py-2 text-sm font-bold no-underline ${
        current ? "bg-ink text-paper" : "text-ink hover:bg-wash"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line py-3">
        <Wordmark />
        <nav aria-label="Screens" className="flex flex-wrap items-center gap-1">
          {tab(`/c/${clinic.slug}/desk`, "Front desk", screen === "desk")}
          {tab(`/c/${clinic.slug}/doctor`, "Doctor", screen === "doctor")}
          {tab(`/c/${clinic.slug}/display`, "TV display", false)}
          <form action={signOutAction}>
            <button type="submit" className="rounded-lg px-3 py-2 text-sm font-bold text-mute hover:bg-wash">
              Sign out
            </button>
          </form>
        </nav>
      </header>
      <main id="main" className="pt-6">
        <div className="mb-6">
          <h1 className="text-3xl">{screen === "desk" ? "Front desk" : "Doctor console"}</h1>
          <p className="text-mute">
            {clinic.name}, {longDate(date)}
          </p>
        </div>
        {children}
      </main>
    </div>
  );
}

export function StaffSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-6" aria-busy="true" aria-label="Loading the queue">
      <div className="skeleton h-10 w-40" />
      <div className="skeleton h-8 w-64" />
      <div className="skeleton h-40" />
      <div className="skeleton h-64" />
    </div>
  );
}
