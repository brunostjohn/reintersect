import type { StagedHeld } from "./stagedHeld.svelte";
import type { StagedStoreShape } from "./types";
import { Clock, Effect, Option } from "effect";

export interface StagedConfirmOptions {
  readonly held: StagedHeld;
  readonly storeOf: (messageId: string) => StagedStoreShape;
  readonly stageLock: Effect.Semaphore;
  readonly redispatch: (messageId: string) => Effect.Effect<unknown>;
}

export const stagedConfirm = ({ held, storeOf, stageLock, redispatch }: StagedConfirmOptions) =>
  Effect.fn("stagedDispatcher.confirm")(function* (messageId: string) {
    const confirmedAt = yield* Clock.currentTimeMillis;

    const confirmed = yield* stageLock
      .withPermits(1)(
        Effect.suspend(() =>
          storeOf(messageId).update(messageId, (entry) => ({ ...entry, confirmedAt })),
        ),
      )
      .pipe(Effect.catchTag("StagedStoreUnavailable", () => Effect.succeed(Option.none())));
    if (Option.isNone(confirmed)) return;

    yield* Effect.sync(() => held.confirm(messageId, confirmedAt));
    yield* redispatch(messageId);
  });
