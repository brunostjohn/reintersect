import type { ChatUpload } from "$lib/components/circleChat/composer/chatUpload.svelte";
import type { StagedApi } from "./stagedApi";
import type { StagedHeld, StagedOwner } from "./stagedHeld.svelte";
import type { FailStagedEntryOptions, StagedEvents } from "./stagedPipeline";
import type { StagedEntry, StagedEvent } from "./types";
import { Array, Effect, Fiber, Option, pipe } from "effect";
import { on } from "svelte/events";
import { SvelteSet } from "svelte/reactivity";
import { useChatUploadClient } from "$lib/components/circleChat/composer/chatComposerAttachments.svelte";
import { needsFileDetails } from "$lib/components/circleChat/composer/chatUploadNodes";
import { readFileDetails } from "$lib/components/circleChat/composer/fileDetails";
import {
  makePageStagedRuntime,
  openPageStagedEvents,
  registerStagedSync,
  requestWorkerRun,
  stagedSyncSupported,
} from "./stagedBridge";
import { stagedConfirm } from "./stagedConfirm";
import { withFile } from "./stagedContent";
import { stagedDurability } from "./stagedDurability";
import { stagedExpiry } from "./stagedExpiry";
import { handOffToWorker, workerCanFinish } from "./stagedHandOff";
import { pageLiveUploads } from "./stagedLive";
import { requestPersistentStorage } from "./stagedPersistence";
import { failStagedEntry, runStagedEntry, StagedLiveUploads } from "./stagedPipeline";
import { seedPublished } from "./stagedPublished";
import {
  awaitsServerRow,
  byQueueOrder,
  hasPendingVideo,
  isFileReady,
  queueMembers,
} from "./stagedQueue";
import { indexedDbStagedStore, makeMemoryStagedStore, StagedStore } from "./stagedStore";
import { heldUploadsOf } from "./stagedUploads";

export interface StagedDispatcherOptions {
  readonly held: StagedHeld;
  readonly sendRow: (entry: StagedEntry, deviceId: string) => boolean;
  readonly onEvent: (event: StagedEvent) => void;
  readonly onResumed: (entries: ReadonlyArray<StagedEntry>) => void;
  readonly onExpired: (entries: ReadonlyArray<StagedEntry>) => void;
}

export interface StagedCommit {
  readonly entry: StagedEntry;
  readonly uploads: ReadonlyArray<ChatUpload>;
}

interface StagedHold extends StagedCommit {
  readonly owner: StagedOwner;
}

const DETAILS_CONCURRENCY = 2;

export const createStagedDispatcher = ({
  held,
  sendRow,
  onEvent,
  onResumed,
  onExpired,
}: StagedDispatcherOptions) => {
  const client = useChatUploadClient();
  const persistent = Effect.runSync(indexedDbStagedStore);
  const volatile = makeMemoryStagedStore();
  const durability = stagedDurability({ held, persistent, volatile });
  const channel = openPageStagedEvents(onEvent);
  const runtime = makePageStagedRuntime(channel.events);
  const live = pageLiveUploads({ held, client });
  const stageLock = Effect.unsafeMakeSemaphore(1);
  const persistStorage = Effect.runSync(Effect.once(requestPersistentStorage));
  const running = new SvelteSet<string>();
  const rerun = new Set<string>();
  const runs = new Map<string, Fiber.RuntimeFiber<unknown>>();
  const fibers = new Set<Fiber.RuntimeFiber<unknown>>();
  const status = $state({ deviceId: "", ready: false, syncSupported: false });

  const storeOf = (messageId: string) => (held.get(messageId)?.volatile ? volatile : persistent);

  const expire = stagedExpiry({ held, storeOf, isRunning: (messageId) => running.has(messageId) });

  const deviceId = persistent.deviceId.pipe(
    Effect.catchTag("StagedStoreUnavailable", () => volatile.deviceId),
  );

  const fork = (effect: Effect.Effect<unknown, never, StagedApi | StagedEvents>) => {
    const fiber = runtime.runFork(effect);

    fibers.add(fiber);
    fiber.addObserver(() => fibers.delete(fiber));

    return fiber;
  };

  const interruptAll = () => {
    Effect.runFork(Fiber.interruptAll([...fibers]));
    fibers.clear();
    runs.clear();
    running.clear();
    rerun.clear();
  };

  const cancel = (messageId: string) => {
    const run = runs.get(messageId);

    rerun.delete(messageId);
    if (run !== undefined) Effect.runFork(Fiber.interrupt(run));
  };

  const runOnPage = (messageId: string): Effect.Effect<void> =>
    Effect.sync(() => {
      if (running.has(messageId)) {
        rerun.add(messageId);
        return;
      }

      running.add(messageId);

      const run = fork(
        durability.recover(messageId).pipe(
          Effect.flatMap((moved) => Effect.when(registerStagedSync, () => moved)),
          Effect.andThen(
            Effect.suspend(() =>
              runStagedEntry(messageId).pipe(
                Effect.provideService(StagedStore, storeOf(messageId)),
              ),
            ),
          ),
          Effect.provideService(StagedLiveUploads, live),
          Effect.ensuring(
            Effect.suspend(() => {
              running.delete(messageId);

              return rerun.delete(messageId) ? runOnPage(messageId) : Effect.void;
            }),
          ),
        ),
      );

      runs.set(messageId, run);
      run.addObserver(() => {
        if (runs.get(messageId) === run) runs.delete(messageId);
      });
    });

  const dispatch = (messageId: string) =>
    Effect.suspend(() => {
      const current = held.get(messageId);

      if (current === undefined || current.entry.state !== "pending") return Effect.void;
      if (current.volatile || current.owner === "page") return runOnPage(messageId);

      return requestWorkerRun(messageId).pipe(
        Effect.flatMap((accepted) =>
          accepted
            ? registerStagedSync
            : Effect.sync(() => held.setOwner(messageId, "page")).pipe(
                Effect.andThen(runOnPage(messageId)),
              ),
        ),
      );
    });

  const refresh = (messageId: string) =>
    storeOf(messageId)
      .get(messageId)
      .pipe(
        Effect.tap(
          Option.match({
            onNone: () => Effect.void,
            onSome: (entry) => Effect.sync(() => held.snapshot(messageId, entry)),
          }),
        ),
        Effect.asVoid,
        Effect.catchTag("StagedStoreUnavailable", () => Effect.void),
      );

  const describeFiles = (messageId: string) =>
    Effect.gen(function* () {
      const current = held.get(messageId);
      if (current === undefined) return;

      const missing = Array.filter(
        current.entry.files,
        ({ kind, node, details }) =>
          needsFileDetails(kind) && node === undefined && details === undefined,
      );
      if (missing.length === 0) return;

      yield* Effect.forEach(
        missing,
        (file) =>
          readFileDetails(new File([file.blob], file.fileName, { type: file.mimeType })).pipe(
            Effect.flatMap((details) =>
              storeOf(messageId).update(
                messageId,
                withFile(file.localId, (stored) => ({ ...stored, details })),
              ),
            ),
          ),
        { concurrency: DETAILS_CONCURRENCY, discard: true },
      );
      yield* refresh(messageId);
      yield* dispatch(messageId);
    }).pipe(Effect.catchTag("StagedStoreUnavailable", () => Effect.void));

  const failWith = (options: FailStagedEntryOptions) =>
    failStagedEntry(options).pipe(
      Effect.provideService(StagedStore, storeOf(options.messageId)),
      Effect.catchTag("StagedStoreUnavailable", () => Effect.void),
    );

  const hold = ({ entry, uploads, owner }: StagedHold) =>
    held.hold({ entry, uploads, volatile: false, owner });

  const kickQueue = (queue: string) =>
    Effect.suspend(() =>
      Effect.forEach(queueMembers(queue, held.pending), ({ messageId }) => dispatch(messageId), {
        discard: true,
      }),
    );

  const updated = (messageId: string) =>
    refresh(messageId).pipe(
      Effect.andThen(
        Effect.when(dispatch(messageId), () => held.get(messageId)?.volatile === true),
      ),
    );

  const confirm = stagedConfirm({
    held,
    storeOf,
    stageLock,
    redispatch: (messageId) => Effect.when(dispatch(messageId), () => !running.has(messageId)),
  });

  const safetyNet = (messageId: string) =>
    Effect.suspend(() =>
      held.get(messageId)?.volatile === false ? registerStagedSync : Effect.void,
    );

  const start = (messageId: string) =>
    Effect.all([dispatch(messageId), describeFiles(messageId), safetyNet(messageId)], {
      concurrency: "unbounded",
      discard: true,
    });

  const commit = (staged: StagedCommit) => {
    const { messageId } = staged.entry;

    hold({ ...staged, owner: "page" });

    return stageLock
      .withPermits(1)(
        Effect.gen(function* () {
          const device = yield* deviceId;

          if (!sendRow(staged.entry, device)) return false;

          yield* durability.persist(staged.entry);

          return true;
        }),
      )
      .pipe(
        Effect.flatMap((sent) =>
          Effect.when(
            Effect.zip(start(messageId), persistStorage, { concurrent: true }),
            () => sent,
          ),
        ),
        Effect.catchTag("StagedStoreUnavailable", () => Effect.void),
      );
  };

  const deferred = (messageId: string) =>
    Effect.suspend(() => {
      const current = held.get(messageId);

      if (current === undefined || awaitsServerRow(current.entry)) return Effect.succeed(false);
      if (status.syncSupported && !current.volatile && !hasPendingVideo(current.entry)) {
        return Effect.succeed(false);
      }

      return failWith({
        messageId,
        failed: Array.filterMap(current.entry.files, (file) =>
          isFileReady(file) ? Option.none() : Option.some(file.localId),
        ),
      }).pipe(Effect.as(true));
    });

  const resume = (memberId: string) =>
    fork(
      Effect.gen(function* () {
        const device = yield* deviceId;
        const syncSupported = yield* stagedSyncSupported;
        const entries = yield* persistent.list.pipe(
          Effect.catchTag("StagedStoreUnavailable", () =>
            Effect.succeed(Array.empty<StagedEntry>()),
          ),
        );

        yield* persistent
          .setActiveMember(memberId)
          .pipe(Effect.catchTag("StagedStoreUnavailable", () => Effect.void));
        yield* seedPublished({ held, store: persistent });

        const mine = pipe(
          entries,
          Array.filter((entry) => entry.memberId === memberId && !held.has(entry.messageId)),
          Array.sort(byQueueOrder),
        );

        yield* Effect.sync(() => {
          for (const entry of mine) {
            hold({
              entry,
              uploads: entry.state === "gone" ? [] : heldUploadsOf(entry),
              owner: hasPendingVideo(entry) ? "page" : "worker",
            });
          }
          status.deviceId = device;
          status.syncSupported = syncSupported;
          status.ready = true;
        });

        const expired = yield* expire;
        const [settled, pending] = pipe(
          mine,
          Array.filterMap(({ messageId }) => Option.fromNullable(held.get(messageId)?.entry)),
          Array.partition(({ state }) => state === "pending"),
        );

        yield* Effect.sync(() => onResumed(Array.appendAll(settled, expired)));
        yield* Effect.forEach(
          pending,
          ({ messageId }) =>
            Effect.zip(dispatch(messageId), describeFiles(messageId), { concurrent: true }),
          { discard: true },
        );
      }).pipe(Effect.catchTag("StagedStoreUnavailable", () => Effect.void)),
    );

  $effect(() => on(window, "pagehide", () => Effect.runSync(handOffToWorker({ held, volatile }))));

  $effect(() => () => {
    interruptAll();
    channel.close();
    void runtime.dispose();
  });

  return {
    storeOf,
    fork,
    commit,
    start,
    dispatch,
    refresh,
    updated,
    kickQueue,
    confirm,
    deferred,
    resume,
    cancel,
    kickAll: () =>
      fork(
        expire.pipe(
          Effect.flatMap((expired) => Effect.sync(() => onExpired(expired))),
          Effect.andThen(
            Effect.suspend(() =>
              Effect.forEach(
                held.entries,
                ({ messageId, state }) =>
                  state === "pending" ? dispatch(messageId) : durability.recover(messageId),
                { discard: true },
              ),
            ),
          ),
        ),
      ),
    reset: () => {
      interruptAll();
      status.ready = false;
    },
    get ready() {
      return status.ready;
    },
    get deviceId() {
      return status.deviceId;
    },
    workerCanFinish: () => workerCanFinish(held),
    get running() {
      return running.size > 0;
    },
  };
};

export type StagedDispatcher = ReturnType<typeof createStagedDispatcher>;
