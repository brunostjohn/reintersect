import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { Array, Effect } from "effect";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { showToast } from "@/lib/toast";

const endCallRequest = Effect.fn("calls.end")(function* (callId: string) {
  const client = yield* APIClient;

  yield* client.Calls.endCall({ path: { callId } });
});

const retryProcessingRequest = Effect.fn("calls.retryProcessing")(function* (callId: string) {
  const client = yield* APIClient;

  yield* client.Calls.retryCallProcessing({ path: { callId } });
});

const deleteRecapRequest = Effect.fn("calls.deleteRecap")(function* (callId: string) {
  const client = yield* APIClient;

  yield* client.Calls.deleteCallRecap({ path: { callId } });
});

interface SendRecapOptions {
  callId: string;
  inviteIds: readonly [string, ...string[]];
}

const sendRecapRequest = Effect.fn("calls.sendRecapToGuests")(function* ({
  callId,
  inviteIds,
}: SendRecapOptions) {
  const client = yield* APIClient;

  yield* client.Calls.sendCallRecapToGuests({ path: { callId }, payload: { inviteIds } });
});

interface PromiseNudgedOptions {
  callId: string;
  memoryId: string;
}

const promiseNudgedRequest = Effect.fn("calls.markPromiseNudged")(function* ({
  callId,
  memoryId,
}: PromiseNudgedOptions) {
  const client = yield* APIClient;

  yield* client.Calls.markCallPromiseNudged({ path: { callId, memoryId } });
});

interface RunOptions {
  failure: string;
  success?: string;
}

const run = (effect: Effect.Effect<void, unknown, APIClient>, { failure, success }: RunOptions) =>
  ReintersectClientRuntime.runPromise(effect).then(
    () => {
      if (success !== undefined) showToast({ kind: "success", title: success });
      return true;
    },
    (error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: failure });
      return false;
    },
  );

export const endCallForEveryone = (callId: string) =>
  run(endCallRequest(callId), { failure: m.calls_end_failed({ noun: "call" }) });

export const retryCallProcessing = (callId: string) =>
  run(retryProcessingRequest(callId), { failure: m.calls_retry_processing_failed() });

export const deleteCallRecap = (callId: string) =>
  run(deleteRecapRequest(callId), { failure: m.calls_recap_delete_failed() });

export const sendCallRecapToGuests = (callId: string, inviteIds: readonly string[]) =>
  Array.isNonEmptyReadonlyArray(inviteIds)
    ? run(sendRecapRequest({ callId, inviteIds }), {
        failure: m.calls_recap_send_failed(),
        success: m.calls_recap_send_done({ count: inviteIds.length }),
      })
    : Promise.resolve(false);

export const markCallPromiseNudged = (options: PromiseNudgedOptions) =>
  run(promiseNudgedRequest(options), { failure: m.activity_follow_up_failed() });
