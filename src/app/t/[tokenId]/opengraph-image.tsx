import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { publicIdSchema } from "@/lib/schemas";
import { getDb } from "@/server/db";
import { findTokenClinic } from "@/server/queue";

export const alt = "Clinic token number";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * The preview WhatsApp shows for a token link: the number and the clinic.
 * Never the patient's name.
 */
export default async function Image({ params }: { params: Promise<{ tokenId: string }> }) {
  await connection();
  const id = publicIdSchema.safeParse((await params).tokenId);
  const found = id.success ? await findTokenClinic(getDb(), id.data).catch(() => null) : null;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "#d4372b",
          padding: 56,
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: "#ffffff",
            borderRadius: 28,
            padding: "44px 56px",
            width: "100%",
            color: "#1b1f27",
          }}
        >
          <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>
            {found ? found.clinicName : "QueueLess"}
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 36 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 36, color: "#5c626e" }}>
                {found ? "Token" : "Token not found"}
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: 300,
                  fontWeight: 800,
                  lineHeight: 1,
                  color: "#d4372b",
                  letterSpacing: -12,
                }}
              >
                {found ? String(found.number) : "?"}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 32, color: "#5c626e" }}>
            <div style={{ display: "flex" }}>
              {found ? `${found.doctorName}, room ${found.room}` : ""}
            </div>
            <div style={{ display: "flex", fontWeight: 700, color: "#1b1f27" }}>
              Live place in line on QueueLess
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
