import type { StagedUploads } from "@reintersect/database/browser";
import type {
  StagedComposer,
  StagedDiscard,
  StagedEntry,
  StagedEvent,
  StagedRowState,
  StagedSend,
  StagedStatusEvent,
  StagedTarget,
} from "./types";
import { queries } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";
import { Array, Effect, Match, Option } from "effect";
import { getContext, setContext } from "svelte";
import { on } from "svelte/events";
import { useAuthContext } from "$lib/components/authGuard/context";
import { getProduct } from "$lib/product";
import { StagedComposers } from "./stagedComposers";
import { createStagedDispatcher } from "./stagedDispatcher.svelte";
import { conversationIdsFor, createStagedFailures } from "./stagedFailures";
import { StagedHeld } from "./stagedHeld.svelte";
import { queuePlacement } from "./stagedQueue";
import { createStagedReturns } from "./stagedReturns";
import { createStagedSender } from "./stagedSender.svelte";
import { entryFilesOf, releaseUploads } from "./stagedUploads";

const STAGED_UPLOADER_KEY = Symbol("stagedUploader");

const KICK_INTERVAL_MS = 30_000;

const DESTINATION_TTL = "1m";

interface StagedRowUploads {
  readonly messageId: string;
  readonly uploads: StagedUploads;
}

export const createStagedUploader = () => {
  const z = useZero();
  const auth = useAuthContext();
  const held = new StagedHeld({
    preload: (target) => {
      const preload =
        target.kind === "direct"
          ? z.current?.preload(queries.people.stagedMessages({ personId: target.toMemberId }), {
              ttl: DESTINATION_TTL,
            })
          : z.current?.preload(queries.circleChat.stagedMessages({ teamId: target.teamId }), {
              ttl: DESTINATION_TTL,
            });

      return () => preload?.cleanup();
    },
  });
  const composers = new StagedComposers();
  const sender = createStagedSender({
    held,
    onRejected: (messageId) => failures.rejected(messageId),
    onResent: (messageId) => failures.resent(messageId),
    onConfirmed: (messageId) => dispatcher.fork(dispatcher.confirm(messageId)),
  });
  const dispatcher = createStagedDispatcher({
    held,
    sendRow: sender.sendRow,
    onEvent: (event) => onEvent(event),
    onResumed: (entries) => {
      failures.resumed(entries);
      returns.resumed(entries);
    },
    onExpired: (entries) => returns.expired(entries),
  });
  const failures = createStagedFailures({ held, dispatcher, composers });
  const returns = createStagedReturns({ held, dispatcher, composers });

  const forgetUploads = (messageId: string) => {
    dispatcher.cancel(messageId);
    releaseUploads(held.uploads(messageId));
    held.forget(messageId);
  };

  const onStatus = ({ kind, messageId }: StagedStatusEvent) =>
    Match.value(kind).pipe(
      Match.when("publishing", () => held.beginPublish(messageId)),
      Match.when("published", () => held.published(messageId)),
      Match.when("gone", () => returns.gone(messageId)),
      Match.when("updated", () => dispatcher.fork(dispatcher.updated(messageId))),
      Match.when("failed", () =>
        dispatcher.fork(
          dispatcher
            .refresh(messageId)
            .pipe(Effect.andThen(Effect.sync(() => failures.announce(messageId)))),
        ),
      ),
      Match.when("deferred", () =>
        dispatcher.fork(
          dispatcher.deferred(messageId).pipe(
            Effect.tap((failed) =>
              Effect.when(
                Effect.sync(() => failures.wentOffline(messageId)),
                () => failed,
              ),
            ),
          ),
        ),
      ),
      Match.exhaustive,
    );

  const onEvent = (event: StagedEvent) =>
    Match.value(event).pipe(
      Match.when({ kind: "progress" }, (progress) => held.progress(progress)),
      Match.orElse(onStatus),
    );

  const stage = (send: StagedSend) => {
    const now = Date.now();
    const placement = queuePlacement({ entries: held.entries, target: send.target, now });
    const order = Math.max(now, ...Array.map(held.entries, (staged) => staged.order + 1));
    const entry: StagedEntry = {
      messageId: send.id,
      memberId: auth.memberId,
      target: send.target,
      composerKey: send.composerKey,
      body: send.body,
      replyToMessageId: send.replyToMessageId,
      memo: send.memo,
      product: getProduct(),
      sentAt: now,
      order,
      queue: Option.match(placement, { onNone: () => send.id, onSome: ({ queue }) => queue }),
      conversationIds: conversationIdsFor(send.target),
      files: entryFilesOf(send.uploads),
      state: "pending",
    };

    dispatcher.fork(dispatcher.commit({ entry, uploads: send.uploads }));
  };

  const discard = (target: StagedDiscard) => {
    if (held.isPublishing(target.messageId)) return;

    const current = held.get(target.messageId);
    const returning = current?.entry.state === "gone";

    if (current !== undefined && !returning) {
      failures.discarded(target.messageId, current.entry.queue);
    }
    if (!returning) forgetUploads(target.messageId);
    sender.drop(target);
  };

  const heldRowState = (messageId: string): StagedRowState => {
    if (held.isFailed(messageId)) return "failed";
    if (held.get(messageId)?.entry.state === "gone") return "notSent";

    return held.isQueued(messageId) ? "queued" : "uploading";
  };

  const rowState = (messageId: string, uploads: StagedUploads): StagedRowState => {
    if (held.isPublishing(messageId) || held.wasPublished(messageId)) return "publishing";
    if (held.has(messageId)) return heldRowState(messageId);
    if (uploads.length === 0) return "queued";
    if (!dispatcher.ready) return "uploading";
    if (Array.some(uploads, ({ deviceId }) => deviceId === dispatcher.deviceId)) return "notSent";

    return Array.some(uploads, ({ failed }) => failed === true) ? "failedElsewhere" : "uploading";
  };

  const rowStates = (rows: ReadonlyArray<StagedRowUploads>) => {
    const [, states] = Array.mapAccum(rows, false, (headNotSent, { messageId, uploads }) => {
      const own = rowState(messageId, uploads);
      const follows = uploads.length === 0 && !held.has(messageId);

      if (!follows) return [own === "notSent", [messageId, own] as const];

      return [headNotSent, [messageId, headNotSent && own === "queued" ? "notSent" : own] as const];
    });

    return new Map<string, StagedRowState>(states);
  };

  const clear = () => {
    for (const { uploads } of held.values()) releaseUploads(uploads);
    held.clear();
    composers.clear();
    dispatcher.reset();
  };

  const registerComposer = (composerKey: string, composer: StagedComposer) => {
    const unregister = composers.register(composerKey, composer);

    returns.deliver(composerKey);

    return unregister;
  };

  $effect(() =>
    on(window, "online", () => {
      dispatcher.kickAll();
      failures.retryOffline();
    }),
  );

  $effect(() => {
    if (!(held.hasPending || held.hasFailed)) return;

    const kick = () => dispatcher.kickAll();
    const interval = setInterval(kick, KICK_INTERVAL_MS);
    const offVisible = on(document, "visibilitychange", () => {
      if (document.visibilityState === "visible") kick();
    });

    return () => {
      clearInterval(interval);
      offVisible();
    };
  });

  return {
    stage,
    discard,
    retry: failures.retry,
    rowStates,
    clear,
    registerComposer,
    resume: () => dispatcher.resume(auth.memberId),
    queues: (target: StagedTarget) =>
      Option.isSome(queuePlacement({ entries: held.entries, target, now: Date.now() })),
    attachmentFor: (messageId: string, localId: string) => held.attachment(messageId, localId),
    holds: (messageId: string) => held.has(messageId),
    isHandingOff: (messageId: string) => held.isHandingOff(messageId),
    workerCanFinish: () => !held.uploadingOnPage && dispatcher.workerCanFinish(),
    get uploading() {
      return dispatcher.running || held.uploadingOnPage;
    },
    get unsaved() {
      return held.hasUnsaved;
    },
  };
};

export type StagedUploader = ReturnType<typeof createStagedUploader>;

export const provideStagedUploader = () =>
  setContext<StagedUploader>(STAGED_UPLOADER_KEY, createStagedUploader());

export const useStagedUploader = () => {
  const uploader = getContext<StagedUploader | undefined>(STAGED_UPLOADER_KEY);
  if (uploader === undefined) throw new Error("Staged uploader context not found");

  return uploader;
};
