import type { JSONContent } from "@tiptap/core";
import type {
  StagedEntry,
  StagedEntryFile,
  StagedEventsShape,
  StagedLiveUploadsShape,
  StagedMarkFailedRequest,
  StagedRequestError,
  StagedRunOutcome,
} from "./types";
import {
  Array,
  Clock,
  Context,
  Duration,
  Effect,
  Either,
  Option,
  pipe,
  Schedule,
  Schema,
} from "effect";
import { StagedApi } from "./stagedApi";
import { publishedContent, withFile } from "./stagedContent";
import { whenStagedLockFree, withStagedLock } from "./stagedLocks";
import {
  byQueueOrder,
  isEntryUploaded,
  isUnconfirmed,
  nextInQueue,
  waitsInQueue,
} from "./stagedQueue";
import { StagedStore } from "./stagedStore";

const UPLOAD_CONCURRENCY = 3;

const UPLOAD_RETRY = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

const PUBLISH_RETRY = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(5)),
);

export class StagedEvents extends Context.Tag("@reintersect/dashboard/staged/StagedEvents")<
  StagedEvents,
  StagedEventsShape
>() {}

export class StagedLiveUploads extends Context.Tag(
  "@reintersect/dashboard/staged/StagedLiveUploads",
)<StagedLiveUploads, StagedLiveUploadsShape>() {}

export class StagedLiveUploadFailed extends Schema.TaggedError<StagedLiveUploadFailed>()(
  "StagedLiveUploadFailed",
  {},
) {}

export const noLiveUploads = StagedLiveUploads.of({ adopt: () => Option.none() });

type StagedRunRequirements = StagedStore | StagedApi | StagedEvents | StagedLiveUploads;

interface StagedRun {
  readonly outcome: StagedRunOutcome;
  readonly next: Option.Option<string>;
}

interface AdoptedFile {
  readonly file: StagedEntryFile;
  readonly settle: Effect.Effect<JSONContent, StagedLiveUploadFailed>;
}

export interface FailStagedEntryOptions {
  readonly messageId: string;
  readonly failed: ReadonlyArray<string>;
}

const isTransient = ({ _tag }: StagedRequestError) => _tag === "StagedRequestUnreachable";

const isPublishRetryable = ({ _tag }: StagedRequestError) => _tag !== "StagedRequestRejected";

const needsUpload = ({ node, uploadedId }: StagedEntryFile) =>
  node === undefined && uploadedId === undefined;

const settled = (outcome: StagedRunOutcome): StagedRun => ({ outcome, next: Option.none() });

export const markStagedFailed = Effect.fn("stagedPipeline.markFailed")(function* (
  request: StagedMarkFailedRequest,
) {
  const api = yield* StagedApi;

  const skipped = ({ _tag }: StagedRequestError) =>
    Effect.logWarning("Couldn't sync the staged message's failed uploads").pipe(
      Effect.annotateLogs({ messageId: request.messageId, reason: _tag }),
    );

  yield* api.markFailed(request).pipe(
    Effect.retry({ schedule: UPLOAD_RETRY, while: isTransient }),
    Effect.catchTags({
      StagedRequestRejected: skipped,
      StagedRequestUnreachable: skipped,
      StagedMessageGone: skipped,
    }),
  );
});

export const failStagedEntry = Effect.fn("stagedPipeline.fail")(function* ({
  messageId,
  failed,
}: FailStagedEntryOptions) {
  const store = yield* StagedStore;
  const api = yield* StagedApi;
  const events = yield* StagedEvents;

  const marked = yield* store.update(messageId, (entry) => ({
    ...entry,
    state: "failed",
    files: Array.map(entry.files, (file) =>
      failed.includes(file.localId) ? { ...file, failed: true } : file,
    ),
  }));

  if (Option.isNone(marked)) return;

  yield* api.drop({ messageId, product: marked.value.product }).pipe(
    Effect.retry({ schedule: UPLOAD_RETRY, while: isTransient }),
    Effect.catchTags({
      StagedRequestRejected: () => Effect.void,
      StagedRequestUnreachable: () => Effect.void,
      StagedMessageGone: () => Effect.void,
    }),
    Effect.when(() => Array.isEmptyReadonlyArray(failed)),
  );
  yield* events.publish({ kind: "failed", messageId });
  yield* markStagedFailed({
    messageId,
    product: marked.value.product,
    failedLocalIds: Array.filterMap(marked.value.files, ({ localId, failed: fileFailed }) =>
      fileFailed === true ? Option.some(localId) : Option.none(),
    ),
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(failed)));
});

const uploadFile = Effect.fn("stagedPipeline.uploadFile")(function* (
  entry: StagedEntry,
  file: StagedEntryFile,
) {
  const api = yield* StagedApi;
  const store = yield* StagedStore;
  const events = yield* StagedEvents;

  const uploadedId = yield* api
    .upload({
      file,
      product: entry.product,
      onProgress: (progress) =>
        events.publish({
          kind: "progress",
          messageId: entry.messageId,
          localId: file.localId,
          progress,
        }),
    })
    .pipe(
      Effect.retry({ schedule: UPLOAD_RETRY, while: isTransient }),
      Effect.tapErrorTag("StagedRequestRejected", () =>
        failStagedEntry({ messageId: entry.messageId, failed: [file.localId] }),
      ),
    );

  yield* store.update(
    entry.messageId,
    withFile(file.localId, (current) => ({ ...current, uploadedId })),
  );
  yield* events.publish({ kind: "updated", messageId: entry.messageId });
});

const settleLiveFile = Effect.fn("stagedPipeline.settleLiveFile")(function* (
  entry: StagedEntry,
  { file, settle }: AdoptedFile,
) {
  const store = yield* StagedStore;
  const events = yield* StagedEvents;

  const node = yield* settle;

  yield* store.update(
    entry.messageId,
    withFile(file.localId, (current) => ({ ...current, node })),
  );
  yield* events.publish({ kind: "updated", messageId: entry.messageId });
});

const adoptFile = (entry: StagedEntry, adopted: AdoptedFile) =>
  settleLiveFile(entry, adopted).pipe(
    Effect.catchTag("StagedLiveUploadFailed", (failure) =>
      Effect.if(adopted.file.kind === "video", {
        onTrue: () =>
          failStagedEntry({ messageId: entry.messageId, failed: [adopted.file.localId] }).pipe(
            Effect.andThen(Effect.fail(failure)),
          ),
        onFalse: () => uploadFile(entry, adopted.file),
      }),
    ),
  );

const uploadFiles = (entry: StagedEntry) =>
  Effect.gen(function* () {
    const live = yield* StagedLiveUploads;

    const [fresh, adopted] = Array.partitionMap(Array.filter(entry.files, needsUpload), (file) =>
      Option.match(live.adopt(entry.messageId, file), {
        onNone: () => Either.left(file),
        onSome: (settle): Either.Either<AdoptedFile, StagedEntryFile> =>
          Either.right({ file, settle }),
      }),
    );

    yield* Effect.all(
      [
        Effect.forEach(adopted, (file) => adoptFile(entry, file), {
          concurrency: "unbounded",
          discard: true,
        }),
        Effect.forEach(
          Array.filter(fresh, ({ kind }) => kind !== "video"),
          (file) => uploadFile(entry, file),
          { concurrency: UPLOAD_CONCURRENCY, discard: true },
        ),
      ],
      { concurrency: "unbounded", discard: true },
    );
  });

const publishEntry = Effect.fn("stagedPipeline.publish")(function* (entry: StagedEntry) {
  const api = yield* StagedApi;
  const store = yield* StagedStore;
  const events = yield* StagedEvents;

  yield* events.publish({ kind: "publishing", messageId: entry.messageId });
  yield* api
    .publish({
      messageId: entry.messageId,
      kind: entry.target.kind,
      content: publishedContent(entry),
      conversationIds: entry.conversationIds,
      product: entry.product,
    })
    .pipe(
      Effect.retry({ schedule: PUBLISH_RETRY, while: isPublishRetryable }),
      Effect.tapErrorTag("StagedRequestRejected", () =>
        failStagedEntry({ messageId: entry.messageId, failed: [] }),
      ),
    );
  yield* store.take(entry.messageId);

  const publishedAt = yield* Clock.currentTimeMillis;

  yield* store
    .markPublished(entry.messageId, publishedAt)
    .pipe(Effect.catchTag("StagedStoreUnavailable", () => Effect.void));
  yield* events.publish({ kind: "published", messageId: entry.messageId });
});

const deferRun = (messageId: string) =>
  StagedEvents.pipe(
    Effect.flatMap((events) => events.publish({ kind: "deferred", messageId })),
    Effect.as(settled("deferred")),
  );

const settleGone = Effect.fn("stagedPipeline.settleGone")(function* (messageId: string) {
  const store = yield* StagedStore;
  const events = yield* StagedEvents;

  const awaitingRow = yield* store.get(messageId).pipe(
    Effect.map((stored) => Option.exists(stored, isUnconfirmed)),
    Effect.catchTag("StagedStoreUnavailable", () => Effect.succeed(true)),
  );
  if (awaitingRow) return yield* deferRun(messageId);

  yield* store
    .update(messageId, (entry): StagedEntry => ({ ...entry, state: "gone" }))
    .pipe(Effect.catchTag("StagedStoreUnavailable", () => Effect.void));
  yield* events.publish({ kind: "gone", messageId });

  return settled("gone");
});

const runLocked = (messageId: string) =>
  Effect.gen(function* () {
    const store = yield* StagedStore;

    const found = yield* store.get(messageId);
    if (Option.isNone(found)) return settled("gone");
    if (found.value.state !== "pending") return settled(found.value.state);

    yield* uploadFiles(found.value);

    const uploaded = yield* store.get(messageId);
    if (Option.isNone(uploaded)) return settled("gone");

    const entries = yield* store.list;
    if (!isEntryUploaded(uploaded.value) || waitsInQueue(uploaded.value, entries)) {
      return settled("waiting");
    }

    yield* publishEntry(uploaded.value);

    const remaining = yield* store.list;

    return {
      outcome: "published",
      next: Option.map(nextInQueue(uploaded.value.queue, remaining), (next) => next.messageId),
    } satisfies StagedRun;
  }).pipe(
    Effect.catchTags({
      StagedRequestRejected: () => Effect.succeed(settled("failed")),
      StagedLiveUploadFailed: () => Effect.succeed(settled("failed")),
      StagedRequestUnreachable: () => deferRun(messageId),
      StagedMessageGone: () => settleGone(messageId),
      StagedStoreUnavailable: () => Effect.succeed(settled("deferred")),
    }),
  );

const followQueue = ({
  outcome,
  next,
}: StagedRun): Effect.Effect<StagedRunOutcome, never, StagedRunRequirements> =>
  Option.match(next, {
    onNone: () => Effect.succeed(outcome),
    onSome: (following) =>
      withStagedLock(following, runLocked(following)).pipe(
        Effect.flatMap(followQueue),
        Effect.as(outcome),
      ),
  });

export const runStagedEntry = (messageId: string) =>
  whenStagedLockFree(messageId, runLocked(messageId)).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeed<StagedRunOutcome>("held"),
        onSome: followQueue,
      }),
    ),
    Effect.withSpan("stagedPipeline.runEntry"),
  );

export const adoptStagedEntry = (messageId: string) =>
  withStagedLock(messageId, runLocked(messageId)).pipe(
    Effect.flatMap(followQueue),
    Effect.withSpan("stagedPipeline.adoptEntry"),
  );

export const runPendingEntries = Effect.gen(function* () {
  const store = yield* StagedStore;

  const member = yield* store.activeMember;
  const entries = yield* store.list;
  const runnable = pipe(
    entries,
    Array.filter(({ state, memberId }) => state === "pending" && Option.contains(member, memberId)),
    Array.sort(byQueueOrder),
  );

  return yield* Effect.forEach(runnable, ({ messageId }) => runStagedEntry(messageId));
}).pipe(
  Effect.catchTag("StagedStoreUnavailable", () => Effect.succeed(Array.empty<StagedRunOutcome>())),
  Effect.withSpan("stagedPipeline.runPending"),
);
