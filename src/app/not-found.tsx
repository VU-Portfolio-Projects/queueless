import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 py-4">
      <Wordmark />
      <main id="main" className="my-auto py-10">
        <div className="slip-shadow">
          <div className="slip">
            <p className="muted text-sm font-semibold">Token</p>
            <p className="num text-8xl text-[#d4372b]">404</p>
            <div className="slip-tear" />
            <h1 className="text-2xl">This number isn&apos;t in the queue</h1>
            <p className="muted mt-2">
              The link may be mistyped, or the token belongs to a demo clinic that was cleared
              overnight. If you have a paper slip, scan its QR code again.
            </p>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/" className="btn btn-ink">
            Go to the start
          </Link>
          <a href="/demo" className="btn btn-soft">
            Try the demo
          </a>
        </div>
      </main>
    </div>
  );
}
