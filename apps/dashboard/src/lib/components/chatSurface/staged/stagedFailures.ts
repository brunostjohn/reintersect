import type { StagedComposers } from "./stagedComposers";
import type { StagedDispatcher } from "./stagedDispatcher.svelte";
import type { StagedHeld } from "./stagedHeld.svelte";
import type { StagedEntry, StagedTarget } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { Array, Effect, Option } from "effect";
import { toast } from "svelte-sonner";
import { markStagedFailed, StagedEvents } from "./stagedPipeline";
import {
  composerUploadsOf,
  hasFailedFiles,
  heldUploadsOf,
  releaseUploads,
  sendFailedMessage,
  stagedFailureMessage,
} from "./stagedUploads";

export interface StagedFailuresOptions {
  readonly held: StagedHeld;
  readonly dispatcher: StagedDispatcher;
  readonly composers: StagedComposers;
}

interface TakeOptions {
  readonly messageId: string;
  readonly use: (entry: StagedEntry) => Effect.Effect<unknown, never, never>;
}

export const conversationIdsFor = (target: StagedTarget) =>
  target.kind === "direct"
    ? { conversationId: createId(), reverseConversationId: createId() }
    : undefined;

const failureNotice = (messageId: string) => `staged-failure:${messageId}`;

const retried = (entry: StagedEntry): StagedEntry => ({
  ...entry,
  state: "pending",
  files: Array.map(entry.files, (file) => ({ ...file, failed: false })),
});

export const createStagedFailures = ({ held, dispatcher, composers }: StagedFailuresOptions) => {
  const offline = new Set<string>();

  const take = ({ messageId, use }: TakeOptions) =>
    dispatcher.fork(
      dispatcher
        .storeOf(messageId)
        .take(messageId)
        .pipe(
          Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: use })),
          Effect.catchTag("StagedStoreUnavailable", () => Effect.void),
        ),
    );

  const giveBack = (messageId: string) =>
    take({
      messageId,
      use: (entry) =>
        Effect.sync(() => {
          releaseUploads(held.uploads(messageId));
          held.forget(messageId);
          composers.restoreTo(entry.composerKey, {
            body: entry.body,
            uploads: composerUploadsOf(entry, "uploaded"),
          });
        }).pipe(Effect.andThen(dispatcher.kickQueue(entry.queue))),
    });

  const forget = (messageId: string) =>
    Effect.sync(() => {
      releaseUploads(held.uploads(messageId));
      held.forget(messageId);
    });

  const retry = (messageId: string) => {
    const current = held.get(messageId);
    if (current === undefined || !held.isFailed(messageId)) return;

    const entry = retried(current.entry);

    offline.delete(messageId);
    toast.dismiss(failureNotice(messageId));
    releaseUploads(current.uploads);
    held.restart({ ...current, entry, uploads: heldUploadsOf(entry), owner: "page" });
    dispatcher.fork(
      Effect.gen(function* () {
        const events = yield* StagedEvents;

        const stored = yield* dispatcher.storeOf(messageId).update(messageId, retried);

        yield* Option.match(stored, {
          onNone: () => forget(messageId),
          onSome: ({ product }) =>
            events
              .publish({ kind: "updated", messageId })
              .pipe(
                Effect.andThen(markStagedFailed({ messageId, product, failedLocalIds: [] })),
                Effect.andThen(dispatcher.start(messageId)),
              ),
        });
      }).pipe(
        Effect.catchTag("StagedStoreUnavailable", () =>
          Effect.sync(() => held.snapshot(messageId, current.entry)),
        ),
      ),
    );
  };

  const announce = (messageId: string) => {
    const current = held.get(messageId);
    if (current === undefined) return;

    held.settlePublish(messageId);
    for (const upload of current.uploads) upload.abort();
    if (!hasFailedFiles(current.entry)) {
      toast.error(sendFailedMessage(current.entry));
      giveBack(messageId);
      return;
    }

    toast.error(stagedFailureMessage(current.entry), {
      id: failureNotice(messageId),
      action: { label: m.common_actions_try_again(), onClick: () => retry(messageId) },
    });
  };

  const rejected = (messageId: string) => {
    const current = held.get(messageId);
    if (current === undefined) return;

    take({
      messageId,
      use: (entry) =>
        Effect.sync(() =>
          composers.restoreTo(entry.composerKey, {
            body: entry.body,
            uploads: composerUploadsOf(entry, "all"),
          }),
        ).pipe(Effect.andThen(dispatcher.kickQueue(entry.queue))),
    });
    dispatcher.cancel(messageId);
    releaseUploads(current.uploads);
    held.forget(messageId);
  };

  const discarded = (messageId: string, queue: string) => {
    toast.dismiss(failureNotice(messageId));
    offline.delete(messageId);
    take({ messageId, use: () => dispatcher.kickQueue(queue) });
  };

  const resent = (messageId: string) => {
    take({ messageId, use: () => Effect.void });
    releaseUploads(held.uploads(messageId));
    held.forget(messageId);
  };

  const wentOffline = (messageId: string) => {
    offline.add(messageId);
  };

  const retryOffline = () => {
    const waiting = [...offline];

    offline.clear();
    for (const messageId of waiting) retry(messageId);
  };

  const resumed = (entries: ReadonlyArray<StagedEntry>) => {
    const refused = Array.filter(
      entries,
      (entry) => entry.state === "failed" && !hasFailedFiles(entry),
    );

    for (const { messageId } of refused) giveBack(messageId);
  };

  return { announce, retry, rejected, discarded, resent, wentOffline, retryOffline, resumed };
};
