"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;
  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 px-5 py-10">
      <h1 className="text-3xl">This screen could not load</h1>
      <p className="text-mute">
        The queue itself is safe: nothing was lost. This is usually a brief connection problem
        between the app and its database.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-red" onClick={() => retry()}>
          Try again
        </button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full reload is the point here */}
        <a href="/" className="btn btn-soft">
          Go to the start
        </a>
      </div>
      {digest && <p className="text-sm text-mute">Reference: {digest}</p>}
    </main>
  );
}
