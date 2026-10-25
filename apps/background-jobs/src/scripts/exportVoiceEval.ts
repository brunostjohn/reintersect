import type { CallEvalObject } from "@reintersect/effect/calls";
import { parseArgs } from "node:util";
import { FileSystem, Path } from "@effect/platform";
import { BunContext, BunRuntime } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import { callEvalPrefix, callLiveEvalKey, parseCallEvalObjectKey } from "@reintersect/effect/calls";
import { LivePrismaLayer, RedisClientService, S3Service } from "@reintersect/effect/services";
import {
  Array,
  Console,
  Duration,
  Effect,
  Layer,
  Option,
  Order,
  pipe,
  Record,
  Schema,
} from "effect";
import { evalCaptureEnabledFor } from "#calls/live/evalCapture";
import { timelineOrigin } from "#memory/callTurns";

const EVAL_BUCKET = "aphrodite";

const EVAL_URL_TTL = Duration.hours(24);

const MANIFEST_FILE = "manifest.json";

const ExportArgsSchema = Schema.Struct({
  call: Schema.NonEmptyTrimmedString,
  out: Schema.optional(Schema.NonEmptyTrimmedString),
  delete: Schema.Boolean,
});

type ExportArgs = typeof ExportArgsSchema.Type;

class ExportUsageError extends Schema.TaggedError<ExportUsageError>()("ExportUsageError", {
  message: Schema.String,
}) {}

class ExportRefusedError extends Schema.TaggedError<ExportRefusedError>()("ExportRefusedError", {
  callId: Schema.String,
  message: Schema.String,
}) {}

const requireEvalCapture = Effect.fn("voiceEval.requireCapture")(function* (callId: string) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: { organizationId: true },
  });
  const allowed = yield* evalCaptureEnabledFor(call.organizationId);

  if (!allowed) {
    return yield* new ExportRefusedError({
      callId,
      message: `Call ${callId} belongs to a workspace outside VOICE_EVAL_CAPTURE_ORG_IDS, so its chunks are not exported`,
    });
  }
});

const readArgs = Effect.try(() =>
  parseArgs({
    args: process.argv.slice(2),
    options: {
      call: { type: "string" },
      out: { type: "string" },
      delete: { type: "boolean", default: false },
    },
    strict: true,
  }),
).pipe(
  Effect.flatMap(({ values }) => Schema.decodeUnknown(ExportArgsSchema)(values)),
  Effect.mapError(
    () =>
      new ExportUsageError({
        message: "Usage: exportVoiceEval --call <callId> [--out <dir>] [--delete]",
      }),
  ),
);

interface SignedChunk {
  readonly chunk: CallEvalObject;
  readonly url: string;
}

const byStart = Order.mapInput(Order.number, ({ chunk }: SignedChunk) => chunk.startMs);

interface EvalChunks {
  readonly callId: string;
  readonly keys: ReadonlyArray<{ readonly key: string; readonly chunk: CallEvalObject }>;
}

const listEvalChunks = Effect.fn("voiceEval.listChunks")(function* (callId: string) {
  const s3 = yield* S3Service;

  const keys = yield* s3.listKeys({ bucket: EVAL_BUCKET, prefix: callEvalPrefix(callId) });

  return {
    callId,
    keys: Array.filterMap(keys, (key) =>
      pipe(
        parseCallEvalObjectKey(key),
        Option.filter((chunk) => chunk.callId === callId),
        Option.map((chunk) => ({ key, chunk })),
      ),
    ),
  } satisfies EvalChunks;
});

const writeManifest = Effect.fn("voiceEval.writeManifest")(function* (
  { callId, keys }: EvalChunks,
  out: string,
) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: {
      timelineOriginMs: true,
      startedAt: true,
      createdAt: true,
      participants: {
        select: { identity: true, kind: true, memberId: true, personId: true, roomDevice: true },
      },
    },
  });
  const participants = Record.fromEntries(
    Array.map(call.participants, (participant) => [participant.identity, participant] as const),
  );
  const signed = yield* Effect.forEach(
    keys,
    ({ key, chunk }) =>
      s3
        .getFile({ key, cdn: EVAL_BUCKET, expireIn: Duration.toSeconds(EVAL_URL_TTL) })
        .pipe(Effect.map((url): SignedChunk => ({ chunk, url }))),
    { concurrency: 8 },
  );
  const tracks = pipe(
    Array.groupBy(signed, ({ chunk }) => chunk.participantIdentity),
    Record.toEntries,
    Array.map(([participantIdentity, chunks]) => {
      const participant = Record.get(participants, participantIdentity);

      return {
        participantIdentity,
        kind: Option.match(participant, { onNone: () => null, onSome: ({ kind }) => kind }),
        roomDevice: Option.exists(participant, ({ roomDevice }) => roomDevice),
        memberId: Option.getOrNull(Option.flatMapNullable(participant, ({ memberId }) => memberId)),
        personId: Option.getOrNull(Option.flatMapNullable(participant, ({ personId }) => personId)),
        chunks: pipe(
          Array.sort(chunks, byStart),
          Array.map(({ chunk: { chunk, startMs, endMs }, url }) => ({
            chunk,
            startMs,
            endMs,
            url,
          })),
        ),
      };
    }),
  );
  const manifestPath = path.join(out, MANIFEST_FILE);

  yield* fs.makeDirectory(out, { recursive: true });
  yield* fs.writeFileString(
    manifestPath,
    JSON.stringify({ callId, timelineOriginMs: timelineOrigin(call), tracks }, null, 2),
  );
  yield* Console.log(
    `Wrote ${manifestPath}: ${tracks.length} tracks, ${keys.length} chunks, links valid for 24 hours`,
  );
});

const deleteEvalChunks = Effect.fn("voiceEval.deleteChunks")(function* ({
  callId,
  keys,
}: EvalChunks) {
  const s3 = yield* S3Service;
  const redis = yield* RedisClientService;

  yield* s3.deleteFiles({ bucket: EVAL_BUCKET, keys: Array.map(keys, ({ key }) => key) });
  yield* redis.delete(callLiveEvalKey(callId));
  yield* Console.log(`Deleted ${keys.length} eval chunks of call ${callId}`);
});

const exportVoiceEval = Effect.fn("voiceEval.export")(function* (args: ExportArgs) {
  const path = yield* Path.Path;

  const chunks = yield* listEvalChunks(args.call);

  if (!Array.isNonEmptyReadonlyArray(chunks.keys)) {
    return yield* Console.log(`No eval chunks are stored for call ${args.call}`);
  }

  if (args.delete) return yield* deleteEvalChunks(chunks);

  yield* requireEvalCapture(args.call);
  yield* writeManifest(chunks, args.out ?? path.join("voice-eval", args.call));
});

const PrismaLive = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));

const ExportLive = Layer.mergeAll(
  PrismaLive,
  S3Service.Default,
  RedisClientService.Default,
  BunContext.layer,
);

readArgs.pipe(Effect.flatMap(exportVoiceEval), Effect.provide(ExportLive), BunRuntime.runMain);
