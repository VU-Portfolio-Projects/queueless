"use client";

// Replaces the root layout when it fails, so it carries its own minimal styles.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#14161a",
          color: "#f3f4f6",
          padding: 24,
        }}
      >
        <title>QueueLess could not load</title>
        <main style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: 28, margin: "0 0 12px" }}>QueueLess could not load</h1>
          <p style={{ color: "#a0a6b1", lineHeight: 1.5 }}>
            Something failed before the page could draw. The queue is stored safely on the server.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: 16,
              minHeight: 48,
              padding: "0 20px",
              border: 0,
              borderRadius: 10,
              background: "#d4372b",
              color: "#fff",
              fontWeight: 700,
              fontSize: 16,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
