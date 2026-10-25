import type { StagedComposers } from "./stagedComposers";
import type { StagedDispatcher } from "./stagedDispatcher.svelte";
import type { StagedHeld } from "./stagedHeld.svelte";
import type { StagedEntry } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Effect, Option, pipe } from "effect";
import { toast } from "svelte-sonner";
import { joinRestores } from "./stagedComposers";
import { byQueueOrder } from "./stagedQueue";
import { composerUploadsOf, releaseUploads } from "./stagedUploads";

export interface StagedReturnsOptions {
  readonly held: StagedHeld;
  readonly dispatcher: StagedDispatcher;
  readonly composers: StagedComposers;
}

const restoreOf = (entry: StagedEntry) => ({
  body: entry.body,
  uploads: composerUploadsOf(entry, "all"),
});

const isGone = ({ state }: StagedEntry) => state === "gone";

export const createStagedReturns = ({ held, dispatcher, composers }: StagedReturnsOptions) => {
  const restoreAll = (composerKey: string, entries: ReadonlyArray<StagedEntry>) =>
    Array.match(entries, {
      onEmpty: () => undefined,
      onNonEmpty: ([first, ...rest]) =>
        composers.restoreTo(
          composerKey,
          Array.reduce(Array.map(rest, restoreOf), restoreOf(first), joinRestores),
        ),
    });

  const deliver = (composerKey: string) => {
    const returning = pipe(
      held.entries,
      Array.filter((entry) => isGone(entry) && entry.composerKey === composerKey),
      Array.sort(byQueueOrder),
      Array.map((entry) => ({ entry, store: dispatcher.storeOf(entry.messageId) })),
    );

    if (Array.isEmptyReadonlyArray(returning) || !composers.isOpen(composerKey)) return;

    for (const { entry } of returning) held.forget(entry.messageId);
    dispatcher.fork(
      Effect.forEach(returning, ({ entry, store }) =>
        store
          .take(entry.messageId)
          .pipe(
            Effect.catchTag("StagedStoreUnavailable", () => Effect.succeed(Option.some(entry))),
          ),
      ).pipe(
        Effect.flatMap((taken) =>
          Effect.sync(() => restoreAll(composerKey, Array.getSomes(taken))),
        ),
      ),
    );
  };

  const gone = (messageId: string) => {
    const current = held.get(messageId);
    if (current === undefined || isGone(current.entry)) return;

    const { composerKey, queue } = current.entry;
    const kept = dispatcher
      .storeOf(messageId)
      .get(messageId)
      .pipe(
        Effect.map(Option.isSome),
        Effect.catchTag("StagedStoreUnavailable", () => Effect.succeed(true)),
      );

    dispatcher.cancel(messageId);
    releaseUploads(current.uploads);
    held.markGone(messageId);
    dispatcher.fork(
      kept.pipe(
        Effect.flatMap((found) =>
          Effect.if(found, {
            onTrue: () =>
              Effect.sync(() => {
                toast.error(m.circle_chat_composer_send_returned());
                deliver(composerKey);
              }),
            onFalse: () => Effect.sync(() => held.forget(messageId)),
          }),
        ),
        Effect.andThen(dispatcher.kickQueue(queue)),
      ),
    );
  };

  const resumed = (entries: ReadonlyArray<StagedEntry>) => {
    const composerKeys = pipe(
      entries,
      Array.filter(isGone),
      Array.map(({ composerKey }) => composerKey),
      Array.dedupe,
    );

    for (const composerKey of composerKeys) deliver(composerKey);
  };

  const expired = (entries: ReadonlyArray<StagedEntry>) => {
    if (Array.isEmptyReadonlyArray(entries)) return;

    toast.error(m.circle_chat_composer_send_returned());
    resumed(entries);
  };

  return { gone, deliver, resumed, expired };
};
