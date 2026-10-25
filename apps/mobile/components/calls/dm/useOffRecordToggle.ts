import { m } from "@reintersect/copy/messages";
import { Effect } from "effect";
import { useRef, useState } from "react";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { showToast } from "@/lib/toast";

const setOffRecordRequest = Effect.fn("calls.setOffRecord")(function* (
  callId: string,
  offRecord: boolean,
) {
  const client = yield* APIClient;

  yield* client.Calls.setCallOffRecord({ path: { callId }, payload: { offRecord } });
});

export interface OffRecordToggleOptions {
  readonly callId: string;
  readonly off: boolean;
}

export const useOffRecordToggle = ({ callId, off }: OffRecordToggleOptions) => {
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const toggle = async () => {
    if (inFlight.current) return;

    const offRecord = !off;

    inFlight.current = true;
    setPending(true);

    const changed = await ReintersectClientRuntime.runPromise(
      setOffRecordRequest(callId, offRecord).pipe(
        Effect.as(true),
        Effect.orElseSucceed(() => false),
      ),
    );

    inFlight.current = false;
    setPending(false);

    if (changed) return;

    showToast({
      kind: "error",
      title: offRecord
        ? m.calls_stage_off_record_failed({ noun: "call" })
        : m.calls_stage_on_record_failed({ noun: "call" }),
    });
  };

  return { off, pending, toggle };
};

export type OffRecordToggle = ReturnType<typeof useOffRecordToggle>;
