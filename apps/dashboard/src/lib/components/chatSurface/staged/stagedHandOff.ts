import type { StagedHeld } from "./stagedHeld.svelte";
import type { StagedStoreShape } from "./types";
import { Array, Effect, pipe } from "effect";
import { hasWorkerController, requestWorkerAdopt, requestWorkerHandOff } from "./stagedBridge";
import { byQueueOrder, hasPendingVideo } from "./stagedQueue";

export interface StagedHandOffOptions {
  readonly held: StagedHeld;
  readonly volatile: StagedStoreShape;
}

export const workerCanFinish = (held: StagedHeld) =>
  hasWorkerController() && !held.hasUnsaved && !Array.some(held.pending, hasPendingVideo);

export const handOffToWorker = ({ held, volatile }: StagedHandOffOptions) =>
  Effect.gen(function* () {
    const [stored, inMemory] = pipe(
      held.pending,
      Array.filter((entry) => !hasPendingVideo(entry)),
      Array.sort(byQueueOrder),
      Array.partition(({ messageId }) => held.get(messageId)?.volatile === true),
    );

    const entries = yield* Effect.forEach(inMemory, ({ messageId }) =>
      volatile.get(messageId),
    ).pipe(Effect.map(Array.getSomes));

    yield* Array.match(
      Array.map(stored, ({ messageId }) => messageId),
      { onEmpty: () => Effect.void, onNonEmpty: requestWorkerAdopt },
    );
    yield* Array.match(entries, { onEmpty: () => Effect.void, onNonEmpty: requestWorkerHandOff });
  }).pipe(
    Effect.catchTag("StagedStoreUnavailable", () => Effect.void),
    Effect.withSpan("stagedDispatcher.handOff"),
  );
