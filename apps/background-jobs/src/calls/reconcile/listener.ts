import type { ReconcilableCall } from "./types";
import { Effect } from "effect";
import { callsLiveEnabled } from "#calls/live/flag";
import { callListenerLease } from "#calls/live/lease";
import { CallScheduling } from "#calls/scheduling";

export interface EnsureListenerOptions {
  readonly call: ReconcilableCall;
  readonly peoplePresent: boolean;
  readonly nowMs: number;
}

export const ensureListener = Effect.fn("calls.reconcile.ensureListener")(function* ({
  call,
  peoplePresent,
  nowMs,
}: EnsureListenerOptions) {
  const scheduling = yield* CallScheduling;

  if (!peoplePresent) return;

  const enabled = yield* callsLiveEnabled({
    organizationId: call.organizationId,
    userId: call.createdBy.userId,
  });

  if (!enabled) return;

  const lease = yield* callListenerLease(call.id);
  const held = yield* lease.isLocked;

  if (held) return;

  yield* scheduling.scheduleListen({ callId: call.id, dispatchedAtMs: nowMs });
});
