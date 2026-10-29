import type { StoryCitationRef, StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentRunRecord, StoryRunCall } from "./types.ts";
import type { StoryAppliedOp } from "./writes.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { StoryRevertChangeSchema } from "@reintersect/story-doc";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, Option, Schema } from "effect";
import { storyWriteId } from "#stories/write/apply";

export const STORY_UNDO_OP_KIND = "revertWrite";

export const StoryRunUndoRecordSchema = Schema.Struct({
  writeId: Schema.String,
  passGate: Schema.NullOr(StoryGateSchema),
  changes: Schema.NonEmptyArray(StoryRevertChangeSchema),
});

export type StoryRunUndoRecord = typeof StoryRunUndoRecordSchema.Type;

const WRITE_ID_PREFIX = storyWriteId("");

export const revisionIdOfWrite = (writeId: string) =>
  Option.map(
    Option.liftPredicate(writeId, (id) => id.startsWith(WRITE_ID_PREFIX)),
    (id) => id.slice(WRITE_ID_PREFIX.length),
  );

export interface StoryRunWritten {
  readonly opKind: string;
  readonly applied: StoryAppliedOp;
  readonly evidence: ReadonlyArray<StoryCitationRef>;
}

export interface WriteRunRevisionOptions {
  readonly run: StoryAgentRunRecord;
  readonly revisionId: string;
  readonly gate: StoryGate | null;
  readonly targetBlockId: string;
  readonly summary: string;
  readonly call: StoryRunCall;
  readonly written: ReadonlyArray<StoryRunWritten>;
  readonly undo: Option.Option<StoryRunUndoRecord>;
}

export const writeRunRevision = Effect.fn("stories.interactive.revision")(function* ({
  run,
  revisionId,
  gate,
  targetBlockId,
  summary,
  call,
  written,
  undo,
}: WriteRunRevisionOptions) {
  const db = yield* PrismaService;

  const { gateKey } = gateColumns(gate);
  const rows = [
    ...Array.map(written, ({ opKind, applied, evidence }) => ({
      id: createId(),
      revisionId,
      storyId: run.storyId,
      blockId: Option.getOrElse(Array.head(applied.blockIds), () => targetBlockId),
      opKind,
      gateKey,
      beforeJson: applied.before,
      afterJson: applied.after,
      why: null,
      evidence,
    })),
    ...Option.toArray(
      Option.map(undo, (record) => ({
        id: createId(),
        revisionId,
        storyId: run.storyId,
        blockId: targetBlockId,
        opKind: STORY_UNDO_OP_KIND,
        gateKey,
        beforeJson: Schema.encodeSync(StoryRunUndoRecordSchema)(record),
        afterJson: null,
        why: null,
        evidence: [],
      })),
    ),
  ];

  yield* db.storyRevision.create({
    data: {
      id: revisionId,
      storyId: run.storyId,
      ...gateColumns(gate),
      actorKind: "agent",
      memberId: run.memberId,
      reason: run.kind === "prompt" ? "agentPrompt" : "steer",
      summary,
      model: call.model,
      promptVersion: call.promptVersion,
      costUsd: call.costUsd,
      latencyMs: Math.round(call.latencyMs),
      steps: call.steps,
      toolCalls: call.toolCalls,
      repaired: call.repaired,
      throughAt: null,
    },
  });
  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "StoryRevisionOp" (
      "id", "revisionId", "storyId", "blockId", "opKind", "gateKey", "beforeJson", "afterJson",
      "why", "evidence", "createdAt"
    )
    SELECT
      op."id", op."revisionId", op."storyId", op."blockId", op."opKind", op."gateKey",
      op."beforeJson", op."afterJson", op."why", op."evidence", (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS op(
      "id" text, "revisionId" text, "storyId" text, "blockId" text, "opKind" text,
      "gateKey" text, "beforeJson" jsonb, "afterJson" jsonb, "why" text, "evidence" jsonb
    )
  `);
});

export const loadUndoRecord = Effect.fn("stories.interactive.loadUndo")(function* (
  writeId: string,
) {
  const db = yield* PrismaService;

  const row = yield* Option.match(revisionIdOfWrite(writeId), {
    onNone: () => Effect.succeed(null),
    onSome: (revisionId) =>
      db.storyRevisionOp.findFirst({
        where: { revisionId, opKind: STORY_UNDO_OP_KIND },
        select: { beforeJson: true },
      }),
  });

  return Option.flatMap(Option.fromNullable(row), ({ beforeJson }) =>
    Schema.decodeUnknownOption(StoryRunUndoRecordSchema)(beforeJson),
  );
});

export interface DeleteRunRevisionsOptions {
  readonly storyId: string;
  readonly writeIds: ReadonlyArray<string>;
}

export const deleteRunRevisions = Effect.fn("stories.interactive.deleteRevisions")(function* ({
  storyId,
  writeIds,
}: DeleteRunRevisionsOptions) {
  const db = yield* PrismaService;

  const revisionIds = Array.getSomes(Array.map(writeIds, revisionIdOfWrite));

  yield* Effect.when(
    db.storyRevision.deleteMany({ where: { storyId, id: { in: revisionIds } } }),
    () => Array.isNonEmptyReadonlyArray(revisionIds),
  );
});

export const newRunRevision = () => {
  const revisionId = createId();

  return { revisionId, writeId: storyWriteId(revisionId) };
};
