import QRCode from "qrcode";
import { publicIdSchema } from "@/lib/schemas";
import { getDb } from "@/server/db";
import { findTokenClinic } from "@/server/queue";

/** PNG QR code pointing at the patient's live page. Printed on the slip. */
export async function GET(request: Request, ctx: RouteContext<"/api/qr/[tokenId]">) {
  const id = publicIdSchema.safeParse((await ctx.params).tokenId);
  if (!id.success) return new Response("Bad token id", { status: 400 });
  try {
    // Only make codes for tokens that exist, so this is not an open QR service.
    const found = await findTokenClinic(getDb(), id.data);
    if (!found) return new Response("Token not found", { status: 404 });
    const target = new URL(`/t/${id.data}`, request.url).toString();
    const png = await QRCode.toBuffer(target, {
      type: "png",
      errorCorrectionLevel: "M",
      margin: 2,
      width: 480,
      color: { dark: "#14161a", light: "#ffffff" },
    });
    return new Response(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch (err) {
    console.error("[queueless] qr failed", err);
    return new Response("Could not make the QR code", { status: 500 });
  }
}
