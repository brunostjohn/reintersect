import type { StagedEntry, StagedRunOutcome } from "./types";
import { Array, Effect, Layer, ManagedRuntime, Option, Schema } from "effect";
import { stagedApiLayer } from "./stagedApi";
import {
  broadcastStagedEvents,
  openStagedChannel,
  StagedAdoptRequestSchema,
  StagedHandOffRequestSchema,
  StagedRunRequestSchema,
} from "./stagedChannel";
import {
  adoptStagedEntry,
  noLiveUploads,
  runPendingEntries,
  runStagedEntry,
  StagedEvents,
  StagedLiveUploads,
} from "./stagedPipeline";
import { indexedDbStagedStore, makeMemoryStagedStore, StagedStore } from "./stagedStore";

export interface StagedWorkerOptions {
  readonly apiOrigin: string;
  readonly registerSync: () => Promise<void>;
}

export class StagedSyncIncomplete extends Schema.TaggedError<StagedSyncIncomplete>()(
  "StagedSyncIncomplete",
  {},
) {}

const UNFINISHED: ReadonlySet<StagedRunOutcome> = new Set(["deferred", "held"]);

export const makeStagedWorker = ({ apiOrigin, registerSync }: StagedWorkerOptions) => {
  const runtime = ManagedRuntime.make(
    Layer.mergeAll(
      Layer.effect(StagedStore, indexedDbStagedStore),
      stagedApiLayer(apiOrigin),
      Layer.succeed(StagedEvents, broadcastStagedEvents(openStagedChannel())),
      Layer.succeed(StagedLiveUploads, noLiveUploads),
    ),
  );
  const handedOver = makeMemoryStagedStore();

  const deferToSync = Effect.tryPromise(registerSync).pipe(
    Effect.catchTag("UnknownException", () => Effect.void),
  );

  const deferIfUnreachable = (outcome: StagedRunOutcome) =>
    Effect.when(deferToSync, () => outcome === "deferred");

  const runEntry = (messageId: string) =>
    runStagedEntry(messageId).pipe(Effect.tap(deferIfUnreachable));

  const adoptEntry = (messageId: string) =>
    adoptStagedEntry(messageId).pipe(
      Effect.tap(deferIfUnreachable),
      Effect.withSpan("stagedWorker.adoptEntry", { attributes: { messageId } }),
    );

  const keepHandedOver = (entry: StagedEntry) =>
    handedOver
      .get(entry.messageId)
      .pipe(
        Effect.flatMap(
          Option.match({ onNone: () => handedOver.put(entry), onSome: () => Effect.void }),
        ),
      );

  return {
    requestedRun: (data: unknown) =>
      Schema.decodeUnknownOption(StagedRunRequestSchema)(data).pipe(
        Option.map(({ messageId }) => messageId),
        Option.getOrUndefined,
      ),
    requestedAdopt: (data: unknown) =>
      Schema.decodeUnknownOption(StagedAdoptRequestSchema)(data).pipe(
        Option.map(({ messageIds }) => messageIds),
        Option.getOrUndefined,
      ),
    requestedHandOff: (data: unknown) =>
      Schema.decodeUnknownOption(StagedHandOffRequestSchema)(data).pipe(
        Option.map(({ entries }) => entries),
        Option.getOrUndefined,
      ),
    run: (messageId: string) =>
      runEntry(messageId).pipe(Effect.withSpan("stagedWorker.run"), runtime.runPromise),
    adopt: (messageIds: ReadonlyArray<string>) =>
      Effect.forEach(messageIds, adoptEntry, { concurrency: "unbounded" }).pipe(
        Effect.withSpan("stagedWorker.adopt"),
        runtime.runPromise,
      ),
    handOff: (entries: ReadonlyArray<StagedEntry>) =>
      Effect.forEach(entries, keepHandedOver, { discard: true }).pipe(
        Effect.andThen(
          Effect.forEach(entries, ({ messageId }) => adoptEntry(messageId), {
            concurrency: "unbounded",
          }),
        ),
        Effect.provideService(StagedStore, handedOver),
        Effect.catchTag("StagedStoreUnavailable", () =>
          Effect.succeed(Array.empty<StagedRunOutcome>()),
        ),
        Effect.withSpan("stagedWorker.handOff"),
        runtime.runPromise,
      ),
    sync: () =>
      runPendingEntries.pipe(
        Effect.filterOrFail(
          (outcomes) => !Array.some(outcomes, (outcome) => UNFINISHED.has(outcome)),
          () => new StagedSyncIncomplete(),
        ),
        Effect.withSpan("stagedWorker.sync"),
        runtime.runPromise,
      ),
  };
};
