import type { BackfillOutcome, ProcessBackfillOptions } from "./types";
import type { UnfiledChatMemoryParameters } from "./unfiledChatMemory";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { readSmalltalkCursor } from "#circleChat/smalltalk/cursor";
import { extractUnfiledHistory } from "#circleChat/smalltalk/history";
import { workspaceFilter } from "./mediaDiscovery";

export const UNFILED_MEMORY_WINDOW_GAP = Duration.seconds(30);

export const UNFILED_MEMORY_BUSY_WAIT = Duration.minutes(1);

const CheckpointSchema = Schema.Struct({
  after: Schema.NullOr(Schema.String),
  through: Schema.NullOr(Schema.String),
  notBefore: Schema.Number,
  windows: Schema.Number,
  messages: Schema.Number,
  added: Schema.Number,
});

type Checkpoint = typeof CheckpointSchema.Type;

interface ProcessUnfiledChatMemoryOptions extends Omit<ProcessBackfillOptions, "parameters"> {
  readonly parameters: UnfiledChatMemoryParameters;
}

const waiting = (checkpoint: Checkpoint): BackfillOutcome => ({ status: "pending", checkpoint });

export const processUnfiledChatMemory = Effect.fn("backfill.unfiledChatMemory.process")(function* ({
  target,
  scope,
  cutoff,
  checkpoint,
}: ProcessUnfiledChatMemoryOptions) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const saved = yield* Effect.transposeMapOption(Option.fromNullable(checkpoint), (value) =>
    Schema.decodeUnknown(CheckpointSchema, { onExcessProperty: "error" })(value),
  );

  if (Option.isSome(saved) && saved.value.notBefore > now) return waiting(saved.value);

  const circle = yield* db.team.findFirst({
    where: {
      id: target.id,
      kind: "chat",
      orgId: workspaceFilter(scope),
      createdAt: { lte: cutoff },
    },
    select: { id: true },
  });

  if (circle === null) {
    return { status: "skipped", reason: "missing_or_out_of_scope" } satisfies BackfillOutcome;
  }

  const state = yield* Option.match(saved, {
    onNone: () =>
      readSmalltalkCursor(target.id).pipe(
        Effect.map(
          (live): Checkpoint => ({
            after: null,
            through: Option.getOrNull(live),
            notBefore: 0,
            windows: 0,
            messages: 0,
            added: 0,
          }),
        ),
      ),
    onSome: Effect.succeed,
  });
  const result = yield* extractUnfiledHistory({
    teamId: target.id,
    after: Option.fromNullable(state.after),
    through: Option.fromNullable(state.through),
    createdThrough: cutoff,
  });

  if (result._tag === "Skipped") {
    return result.reason === "busy"
      ? waiting({ ...state, notBefore: now + Duration.toMillis(UNFILED_MEMORY_BUSY_WAIT) })
      : ({ status: "skipped", reason: result.reason } satisfies BackfillOutcome);
  }

  const next: Checkpoint = {
    after: Option.getOrElse(result.throughEntryId, () => state.after),
    through: state.through,
    notBefore: result.messages > 0 ? now + Duration.toMillis(UNFILED_MEMORY_WINDOW_GAP) : 0,
    windows: state.windows + (result.messages > 0 ? 1 : 0),
    messages: state.messages + result.messages,
    added: state.added + result.added,
  };

  if (result.more) return waiting(next);

  return {
    status: "succeeded",
    metrics: { windows: next.windows, messages: next.messages, added: next.added },
  } satisfies BackfillOutcome;
});
