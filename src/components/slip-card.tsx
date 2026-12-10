"use client";

import Image from "next/image";
import { enHints } from "@/i18n/en";
import { teHints } from "@/i18n/te";
import type { IssuedSlip } from "./use-queue-actions";

/** The printable token slip: number, room and a QR to the patient's live page. */
export function SlipCard({
  slip,
  clinicName,
  onDismiss,
}: {
  slip: IssuedSlip;
  clinicName: string;
  onDismiss: () => void;
}) {
  return (
    <div className="grid gap-3" data-testid="issued-slip">
      <div className="slip-shadow mx-auto w-full max-w-xs">
        <div className="slip print-slip text-center">
          <p className="muted text-sm font-semibold">{clinicName}</p>
          <p className="muted mt-2 text-sm">Token</p>
          <p className="num text-8xl text-[#d4372b]" data-testid="slip-number">
            {slip.number}
          </p>
          <p className="mt-1 font-bold">
            {slip.doctorName}, room {slip.room}
          </p>
          {slip.name && <p className="muted text-sm">{slip.name}</p>}
          <div className="slip-tear" />
          <Image
            src={`/api/qr/${slip.publicId}`}
            alt={`QR code for token ${slip.number}'s live page`}
            width={168}
            height={168}
            unoptimized
            className="mx-auto rounded-md"
          />
          <p className="muted mt-2 text-sm">{enHints.scanSlip}</p>
          <p className="te muted text-sm">{teHints.scanSlip}</p>
        </div>
      </div>
      <div className="no-print flex flex-wrap justify-center gap-2">
        <button type="button" className="btn btn-ink btn-small" onClick={() => window.print()}>
          Print slip
        </button>
        <a
          className="btn btn-soft btn-small"
          href={`/t/${slip.publicId}`}
          target="_blank"
          rel="noreferrer"
          data-testid="slip-link"
        >
          Open patient page
        </a>
        <button type="button" className="btn btn-soft btn-small" onClick={onDismiss}>
          Done
        </button>
      </div>
    </div>
  );
}
