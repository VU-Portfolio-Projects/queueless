import { Suspense } from "react";
import { connection } from "next/server";
import { getDatabase } from "@netlify/database";

async function Count() {
  await connection();
  const { sql } = getDatabase();
  const rows = await sql`select count(*)::int as n from planets`;
  return <span>{String(rows[0]?.n)}</span>;
}

export default function Home() {
  return (
    <main style={{ padding: 32 }}>
      QueueLess foundation check. planets rows:{" "}
      <Suspense fallback="...">
        <Count />
      </Suspense>
    </main>
  );
}
