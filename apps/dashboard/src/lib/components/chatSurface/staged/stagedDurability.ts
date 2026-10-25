import type { StagedHeld } from "./stagedHeld.svelte";
import type { StagedEntry, StagedStoreShape } from "./types";
import { Effect, Option } from "effect";

export interface StagedDurabilityOptions {
  readonly held: StagedHeld;
  readonly persistent: StagedStoreShape;
  readonly volatile: StagedStoreShape;
}

export const stagedDurability = ({ held, persistent, volatile }: StagedDurabilityOptions) => {
  const persist = (entry: StagedEntry) =>
    persistent
      .put(entry)
      .pipe(
        Effect.catchTag("StagedStoreUnavailable", () =>
          volatile
            .put(entry)
            .pipe(Effect.andThen(Effect.sync(() => held.setVolatile(entry.messageId, true)))),
        ),
      );

  const moveToDisk = (messageId: string, copied: StagedEntry) =>
    Effect.gen(function* () {
      yield* persistent.put(copied);

      const latest = yield* volatile.get(messageId);
      const unchanged = held.has(messageId) && Option.exists(latest, (entry) => entry === copied);

      if (!unchanged) {
        yield* persistent.take(messageId);

        return false;
      }

      yield* volatile.take(messageId);
      yield* Effect.sync(() => held.setVolatile(messageId, false));

      return true;
    });

  const recover = (messageId: string) =>
    Effect.gen(function* () {
      if (held.get(messageId)?.volatile !== true) return false;

      const copied = yield* volatile.get(messageId);

      return yield* Option.match(copied, {
        onNone: () => Effect.succeed(false),
        onSome: (entry) => Effect.uninterruptible(moveToDisk(messageId, entry)),
      });
    }).pipe(
      Effect.catchTag("StagedStoreUnavailable", () => Effect.succeed(false)),
      Effect.withSpan("stagedDispatcher.recover"),
    );

  return { persist, recover };
};
