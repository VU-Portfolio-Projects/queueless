"use client";

import { useCallback, useOptimistic, useRef, useState, useTransition } from "react";
import {
  callNextAction,
  closeSessionAction,
  issueTokenAction,
  noShowAction,
  requeueAction,
  setBreakAction,
  skipAction,
  startConsultAction,
  startNewSessionAction,
} from "@/app/actions";
import { applyOptimistic, type OptimisticAction } from "@/lib/optimistic";
import type { RequeuePlace, StaffState } from "@/lib/queue-view";
import type { ActionResult } from "@/lib/schemas";

export type IssuedSlip = {
  publicId: string;
  number: number;
  doctorName: string;
  room: string;
  name: string | null;
};

const OFFLINE = "Could not reach the server. Check the connection and try again.";

/**
 * Every staff button goes through here: draw the expected result at once
 * (useOptimistic), send the Server Action, then replace the guess with the
 * server's answer, or show why it failed and let React drop the guess.
 */
export function useQueueActions(
  clinic: string,
  state: StaffState,
  publish: (state: StaffState) => void,
) {
  const [optimistic, addOptimistic] = useOptimistic(
    state,
    (current: StaffState, action: OptimisticAction) => applyOptimistic(current, action),
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  // One key per intended token. It only changes after the server confirms, so
  // a double tap or a retry reuses it and the server returns the same token.
  const issueKey = useRef<string | null>(null);

  const run = useCallback(
    (action: OptimisticAction, send: () => Promise<ActionResult<StaffState>>) => {
      setError(null);
      startTransition(async () => {
        addOptimistic(action);
        try {
          const res = await send();
          if (res.ok) publish(res.data);
          else setError(res.error);
        } catch {
          setError(OFFLINE);
        }
      });
    },
    [addOptimistic, publish],
  );

  const issue = useCallback(
    (
      doctor: { sessionId: string; name: string; room: string },
      patient: { name: string; phone: string },
      onIssued: (slip: IssuedSlip) => void,
    ) => {
      issueKey.current ??= crypto.randomUUID();
      const key = issueKey.current;
      const name = patient.name.trim() || null;
      const phone = patient.phone.trim() || null;
      setError(null);
      startTransition(async () => {
        addOptimistic({ type: "issue", sessionId: doctor.sessionId, key, name, phone });
        try {
          const res = await issueTokenAction({
            clinic,
            sessionId: doctor.sessionId,
            key,
            name,
            phone,
          });
          if (!res.ok) {
            setError(res.error);
            return;
          }
          if (issueKey.current === key) issueKey.current = null;
          publish(res.data.state);
          onIssued({
            publicId: res.data.publicId,
            number: res.data.number,
            doctorName: doctor.name,
            room: doctor.room,
            name,
          });
        } catch {
          setError(OFFLINE);
        }
      });
    },
    [addOptimistic, clinic, publish],
  );

  return {
    state: optimistic,
    error,
    isPending,
    clearError: () => setError(null),
    issue,
    callNext: (sessionId: string) =>
      run({ type: "callNext", sessionId }, () => callNextAction({ clinic, sessionId })),
    skip: (sessionId: string, publicId: string) =>
      run({ type: "skip", sessionId, publicId }, () => skipAction({ clinic, sessionId, publicId })),
    noShow: (sessionId: string, publicId: string) =>
      run({ type: "noShow", sessionId, publicId }, () =>
        noShowAction({ clinic, sessionId, publicId }),
      ),
    requeue: (sessionId: string, publicId: string, place: RequeuePlace) =>
      run({ type: "requeue", sessionId, publicId, place }, () =>
        requeueAction({ clinic, sessionId, publicId, place }),
      ),
    startConsult: (sessionId: string, publicId: string) =>
      run({ type: "startConsult", sessionId, publicId }, () =>
        startConsultAction({ clinic, sessionId, publicId }),
      ),
    setBreak: (sessionId: string, onBreak: boolean) =>
      run({ type: "break", sessionId, onBreak }, () =>
        setBreakAction({ clinic, sessionId, onBreak }),
      ),
    close: (sessionId: string) =>
      run({ type: "close", sessionId }, () => closeSessionAction({ clinic, sessionId })),
    startNew: (sessionId: string) =>
      run({ type: "close", sessionId }, () => startNewSessionAction({ clinic, sessionId })),
  };
}

export type QueueActions = ReturnType<typeof useQueueActions>;
