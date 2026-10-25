import type { StagedHeld } from "./stagedHeld.svelte";
import type { StagedEntry, StagedStoreShape } from "./types";
import { STAGED_MESSAGE_SWEEP_AGE } from "@reintersect/database/browser";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { whenStagedLockFree } from "./stagedLocks";
import { byQueueOrder, expiringQueues } from "./stagedQueue";
import { releaseUploads } from "./stagedUploads";

export interface StagedExpiryOptions {
  readonly held: StagedHeld;
  readonly storeOf: (messageId: string) => StagedStoreShape;
  readonly isRunning: (messageId: string) => boolean;
}

interface ExpiryWalk {
  readonly open: boolean;
  readonly expired: ReadonlyArray<StagedEntry>;
}

const WALK_START: ExpiryWalk = { open: true, expired: [] };

const goneOf = (entry: StagedEntry): StagedEntry => ({ ...entry, state: "gone" });

export const stagedExpiry = ({ held, storeOf, isRunning }: StagedExpiryOptions) => {
  const retire = (messageId: string) =>
    Effect.sync(() => {
      releaseUploads(held.uploads(messageId));
      held.markGone(messageId);
    });

  const release = (messageId: string) =>
    Effect.sync(() => {
      releaseUploads(held.uploads(messageId));
      held.forget(messageId);
    });

  const settle = Effect.fn("stagedExpiry.settle")(function* (entry: StagedEntry) {
    const { messageId } = entry;
    const store = storeOf(messageId);

    const stored = yield* store.get(messageId);

    if (Option.isNone(stored)) {
      yield* release(messageId);

      return "settled" as const;
    }
    if (stored.value.state === "gone") {
      yield* retire(messageId);

      return "settled" as const;
    }
    if (stored.value.state !== entry.state || isRunning(messageId)) return "kept" as const;

    yield* store.put(goneOf(stored.value));
    yield* retire(messageId);

    return "expired" as const;
  });

  const expireQueue = (members: ReadonlyArray<StagedEntry>) =>
    Effect.reduce(members, WALK_START, (walk, entry) =>
      Effect.if(walk.open, {
        onTrue: () =>
          whenStagedLockFree(entry.messageId, settle(entry)).pipe(
            Effect.map(Option.getOrElse(() => "kept" as const)),
            Effect.catchTag("StagedStoreUnavailable", () => Effect.succeed("kept" as const)),
            Effect.map((outcome) => ({
              open: outcome !== "kept",
              expired:
                outcome === "expired" ? Array.append(walk.expired, goneOf(entry)) : walk.expired,
            })),
          ),
        onFalse: () => Effect.succeed(walk),
      }),
    ).pipe(Effect.map(({ expired }) => expired));

  return Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;

    const expired = yield* Effect.forEach(
      expiringQueues({
        entries: held.entries,
        sentBefore: now - Duration.toMillis(STAGED_MESSAGE_SWEEP_AGE),
        isRunning,
      }),
      expireQueue,
    );

    return Array.sort(Array.flatten(expired), byQueueOrder);
  }).pipe(Effect.withSpan("stagedDispatcher.expire"));
};
