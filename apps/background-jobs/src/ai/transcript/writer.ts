import type { TranscriptParentEvent } from "@reintersect/database/agentTranscript";
import type { AgentUIMessage } from "#exports/ai/index";
import type {
  MakeTranscriptWriterOptions,
  TranscriptMessageWrite,
  TranscriptRowCache,
  TranscriptWriteRequest,
  TranscriptWriter,
  WrittenTranscript,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { transcriptRowFingerprints, transcriptRows } from "@reintersect/database/agentTranscript";
import {
  Cause,
  Clock,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Match,
  Option,
  pipe,
  Ref,
  Schedule,
  Schema,
  Struct,
} from "effect";
import { diffFingerprintedRows } from "./diffRows";
import { transcriptStepRows } from "./stepRows";
import { storedFingerprints } from "./storedRows";
import { diffCounts, writeTranscriptDiff } from "./writeDiff";

const STEP_WRITE_TIMEOUT = Duration.seconds(3);

const SEAL_WRITE_TIMEOUT = Duration.seconds(5);

const SEAL_WRITE_RETRY = Schedule.exponential(Duration.millis(200)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

const TRANSIENT_WRITE_FAILURES: ReadonlySet<string> = new Set([
  "PrismaConnectionError",
  "PrismaTransactionConflictError",
  "TimeoutException",
]);

export class TranscriptSealFailure extends Schema.TaggedError<TranscriptSealFailure>()(
  "TranscriptSealFailure",
  { messageId: Schema.String, reason: Schema.String },
) {}

export class TranscriptParentEventMissingError extends Schema.TaggedError<TranscriptParentEventMissingError>()(
  "TranscriptParentEventMissingError",
  { messageId: Schema.String },
) {}

const FailureReason = Schema.Union(
  Schema.Struct({ _tag: Schema.String }).pipe(Schema.pluck("_tag")),
  Schema.Struct({ code: Schema.String }).pipe(Schema.pluck("code")),
);

const failureReason = (failure: unknown) =>
  Option.getOrElse(Schema.decodeUnknownOption(FailureReason)(failure), () => "UnknownError");

const StoredShell = Schema.Struct({
  metadata: Schema.optional(
    Schema.Struct({
      recovery: Schema.optional(
        Schema.Struct({ resumedFromStreamId: Schema.String, at: Schema.Number }),
      ),
    }),
  ),
});

const serverMetadataOf = (stored: { readonly message: unknown } | null) =>
  pipe(
    Option.fromNullable(stored),
    Option.flatMap(({ message }) => Schema.decodeUnknownOption(StoredShell)(message)),
    Option.flatMapNullable(({ metadata }) => metadata),
    Option.getOrElse(() => ({})),
  );

const writeBudgetOf = ({ _tag }: TranscriptWriteRequest) =>
  _tag === "Seal" ? SEAL_WRITE_TIMEOUT : STEP_WRITE_TIMEOUT;

const shellOf = (message: AgentUIMessage, metadata: unknown) => ({
  id: message.id,
  role: message.role,
  metadata,
  parts: [],
});

const openMetadataOf = ({ metadata }: AgentUIMessage) =>
  Option.match(Option.fromNullable(metadata?.timing), {
    onNone: () => metadata,
    onSome: (timing) => ({ ...metadata, timing: Struct.omit(timing, "finishedAt") }),
  });

export const makeTranscriptWriter = Effect.fn("ai.makeTranscriptWriter")(function* ({
  conversationId,
  streamId,
}: MakeTranscriptWriterOptions) {
  const written = yield* Ref.make(HashMap.empty<string, WrittenTranscript>());
  const rowCaches = yield* Ref.make(HashMap.empty<string, TranscriptRowCache>());
  const parents = yield* Ref.make(HashMap.empty<string, TranscriptParentEvent>());
  const sealed = yield* Ref.make(HashSet.empty<string>());
  const reopened = yield* Ref.make(HashSet.empty<string>());
  const permit = yield* Effect.makeSemaphore(1);

  const parentEventOf = Effect.fn("ai.transcript.parentEvent")(function* (messageId: string) {
    const db = yield* PrismaService;

    const cached = HashMap.get(yield* Ref.get(parents), messageId);

    if (Option.isSome(cached)) return cached.value;

    const parentEvent = yield* db.memberAgentConversationEvent
      .findFirst({
        where: { assistantMessageId: messageId, conversationId },
        select: { id: true, sortPath: true },
      })
      .pipe(
        Effect.flatMap(Option.fromNullable),
        Effect.catchTag("NoSuchElementException", () =>
          Effect.fail(new TranscriptParentEventMissingError({ messageId })),
        ),
      );

    yield* Ref.update(parents, HashMap.set(messageId, parentEvent));

    return parentEvent;
  });

  const storedTranscript = Effect.fn("ai.transcript.storedTranscript")(function* (
    messageId: string,
  ) {
    const db = yield* PrismaService;

    const stored = yield* db.memberAgentConversationAssistantMessage.findFirst({
      where: { id: messageId, conversationId },
      select: { message: true },
    });

    return {
      fingerprints: yield* storedFingerprints(messageId),
      columns: Option.none<string>(),
      shell: Option.none<string>(),
      serverMetadata: serverMetadataOf(stored),
    };
  });

  const stepRowsOf = (message: AgentUIMessage, parentEvent: TranscriptParentEvent) =>
    Ref.modify(rowCaches, (caches) => {
      const step = transcriptStepRows({
        conversationId,
        parentEvent,
        message,
        cache: HashMap.get(caches, message.id),
      });

      return [step, HashMap.set(caches, message.id, step.cache)] as const;
    });

  const sealRowsOf = (message: AgentUIMessage, parentEvent: TranscriptParentEvent) =>
    Ref.update(rowCaches, HashMap.remove(message.id)).pipe(
      Effect.map(() => {
        const rows = transcriptRows({ conversationId, parentEvent, message, settled: true });

        return { rows, fingerprints: transcriptRowFingerprints(rows) };
      }),
    );

  const write = Effect.fn("ai.transcript.write")(function* (
    message: AgentUIMessage,
    request: TranscriptWriteRequest,
  ) {
    const db = yield* PrismaService;

    const parentEvent = yield* parentEventOf(message.id);
    const reopen = HashSet.has(yield* Ref.get(reopened), message.id);
    const previous = yield* Option.match(HashMap.get(yield* Ref.get(written), message.id), {
      onNone: () => storedTranscript(message.id),
      onSome: Effect.succeed,
    });
    const next = yield* Match.value(request).pipe(
      Match.tagsExhaustive({
        Step: () => stepRowsOf(message, parentEvent),
        Seal: () => sealRowsOf(message, parentEvent),
      }),
    );
    const diff = diffFingerprintedRows({
      previous: previous.fingerprints,
      rows: next.rows,
      fingerprints: next.fingerprints,
    });
    const { created, updated, removed } = diffCounts(diff);
    const columns = JSON.stringify(next.rows.message);
    const nextShell = shellOf(
      message,
      Match.value(request).pipe(
        Match.tagsExhaustive({
          Step: () => ({
            ...openMetadataOf(message),
            ...previous.serverMetadata,
            traceId: streamId,
          }),
          Seal: () => ({ ...message.metadata, ...previous.serverMetadata }),
        }),
      ),
    );
    const shell = JSON.stringify(nextShell);
    const shellChanged = !Option.contains(previous.shell, shell);
    const unchanged =
      request._tag === "Step" &&
      !reopen &&
      created + updated + removed === 0 &&
      Option.contains(previous.columns, columns) &&
      !shellChanged;
    const messageWrite = Match.value(request).pipe(
      Match.tagsExhaustive({
        Step: (): TranscriptMessageWrite =>
          shellChanged ? { _tag: "Step", shell: nextShell } : { _tag: "Step" },
        Seal: ({ completedAt }): TranscriptMessageWrite => ({
          _tag: "Seal",
          shell: nextShell,
          completedAt,
        }),
      }),
    );

    yield* Effect.annotateCurrentSpan({
      "chat.id": conversationId,
      "chat.stream_id": streamId,
      "chat.message_id": message.id,
      "transcript.write": request._tag,
      "transcript.reopen": reopen,
      "transcript.steps": next.rows.message.persistedSteps,
      "transcript.skipped": unchanged,
    });

    if (unchanged) return;

    yield* db
      .$transaction(
        writeTranscriptDiff({
          conversationId,
          messageId: message.id,
          diff,
          messageColumns: next.rows.message,
          messageWrite,
          reopen,
        }),
        { timeout: Duration.toMillis(writeBudgetOf(request)) },
      )
      .pipe(
        Effect.zipRight(
          Ref.update(written, (entries) =>
            HashMap.set(entries, message.id, {
              fingerprints: diff.fingerprints,
              columns: Option.some(columns),
              shell: Option.some(shell),
              serverMetadata: previous.serverMetadata,
            }),
          ),
        ),
        Effect.zipRight(Ref.update(reopened, HashSet.remove(message.id))),
        Effect.uninterruptible,
      );
  });

  const isSealed = (messageId: string) => Effect.map(Ref.get(sealed), HashSet.has(messageId));

  const writer: TranscriptWriter = {
    step: (message) =>
      Effect.unlessEffect(
        write(message, { _tag: "Step" }).pipe(
          Effect.timeout(STEP_WRITE_TIMEOUT),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Assistant transcript step write failed").pipe(
              Effect.annotateLogs({
                conversationId,
                streamId,
                messageId: message.id,
                reason: failureReason(Cause.squash(cause)),
              }),
            ),
          ),
        ),
        isSealed(message.id),
      ).pipe(permit.withPermits(1), Effect.asVoid),
    seal: (message) =>
      Effect.unlessEffect(
        Effect.gen(function* () {
          const completedAt = new Date(yield* Clock.currentTimeMillis);

          yield* write(message, { _tag: "Seal", completedAt }).pipe(
            Effect.timeout(SEAL_WRITE_TIMEOUT),
            Effect.retry({
              schedule: SEAL_WRITE_RETRY,
              while: ({ _tag }) => TRANSIENT_WRITE_FAILURES.has(_tag),
            }),
            Effect.mapError(
              (failure) =>
                new TranscriptSealFailure({
                  messageId: message.id,
                  reason: failureReason(failure),
                }),
            ),
          );
          yield* Ref.update(sealed, HashSet.add(message.id));
        }),
        isSealed(message.id),
      ).pipe(permit.withPermits(1), Effect.asVoid),
    reopen: (messageId) =>
      Effect.all(
        [
          Ref.update(sealed, HashSet.remove(messageId)),
          Ref.update(written, HashMap.remove(messageId)),
          Ref.update(rowCaches, HashMap.remove(messageId)),
          Ref.update(reopened, HashSet.add(messageId)),
        ],
        { discard: true },
      ).pipe(permit.withPermits(1)),
  };

  return writer;
});
