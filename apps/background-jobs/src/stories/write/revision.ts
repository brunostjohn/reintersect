import type { StoryOpWritten, StoryRevisionReasonForWrite } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import type { StoryStatusDecision } from "#stories/write/phase";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, DateTime, Effect, Match, Option } from "effect";
import { STORY_TITLE_BLOCK_ID } from "#stories/write/blockList";
import { citationRefs } from "#stories/write/nodes";
import { storyOpCites } from "#stories/write/ops";
import { storyPassGate } from "#stories/write/simulate";

export const STORY_STATUS_BLOCK_ID = "status";

type StatusApplied = Extract<StoryStatusDecision, { readonly _tag: "Apply" }>;

const whyOf = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminators("kind")({
      RewriteNow: ({ why }) => Option.some(why),
      FoldHistory: ({ why }) => Option.some(why),
      ReviseBlock: ({ why }) => Option.some(why),
      DeleteBlock: ({ why }) => Option.some(why),
      SetStatus: ({ why }) => Option.some(why),
      Retitle: ({ why }) => Option.some(why),
    }),
    Match.orElse(() => Option.none<string>()),
  );

export interface RevisionOpRowsOptions {
  readonly revisionId: string;
  readonly result: StoryWriterPassResult;
  readonly written: ReadonlyArray<StoryOpWritten>;
  readonly status: Option.Option<{ readonly op: StoryOp; readonly decision: StatusApplied }>;
}

interface RevisionOpRow {
  readonly op: StoryOp;
  readonly blockId: string;
  readonly before: unknown;
  readonly after: unknown;
}

export const revisionOpRows = ({ revisionId, result, written, status }: RevisionOpRowsOptions) => {
  const { ctx } = result;
  const { gateKey } = gateColumns(storyPassGate(ctx.pass));
  const row = ({ op, blockId, before, after }: RevisionOpRow) => ({
    id: createId(),
    revisionId,
    storyId: ctx.storyId,
    blockId,
    opKind: op.kind,
    gateKey,
    beforeJson: before,
    afterJson: after,
    why: Option.getOrNull(whyOf(op)),
    evidence: citationRefs(ctx, storyOpCites(op)),
  });

  return [
    ...Array.flatMap(written, ({ op, results }) =>
      Array.map(results, ({ blockIds, before, after }) =>
        row({
          op,
          blockId: Option.getOrElse(Array.head(blockIds), () => STORY_TITLE_BLOCK_ID),
          before,
          after,
        }),
      ),
    ),
    ...Option.toArray(
      Option.map(status, ({ op, decision: { row: before, next, whereStands } }) =>
        row({
          op,
          blockId: STORY_STATUS_BLOCK_ID,
          before: {
            phase: before.phase,
            waitingOnMemberIds: before.waitingOnMemberIds,
            waitingOnPersonIds: before.waitingOnPersonIds,
            waitingOnProbablePersonIds: before.waitingOnProbablePersonIds,
          },
          after: {
            phase: next.phase,
            waitingOnMemberIds: next.waitingOnMemberIds,
            waitingOnPersonIds: next.waitingOnPersonIds,
            waitingOnProbablePersonIds: next.waitingOnProbablePersonIds,
            whereStands,
          },
        }),
      ),
    ),
  ];
};

export interface WriteRevisionOptions {
  readonly revisionId: string;
  readonly reason: StoryRevisionReasonForWrite;
  readonly summary: string;
  readonly result: StoryWriterPassResult;
  readonly rows: ReturnType<typeof revisionOpRows>;
  readonly throughAt: Option.Option<DateTime.Utc>;
}

export const writeRevision = Effect.fn("stories.write.revision")(function* ({
  revisionId,
  reason,
  summary,
  result,
  rows,
  throughAt,
}: WriteRevisionOptions) {
  const db = yield* PrismaService;

  yield* db.storyRevision.create({
    data: {
      id: revisionId,
      storyId: result.ctx.storyId,
      ...gateColumns(storyPassGate(result.ctx.pass)),
      actorKind: "agent",
      memberId: null,
      reason,
      summary,
      model: result.model,
      promptVersion: result.promptVersion,
      costUsd: result.costUsd,
      latencyMs: Math.round(result.latencyMs),
      steps: result.steps,
      toolCalls: result.toolCalls,
      repaired: result.repaired,
      throughAt: Option.getOrNull(Option.map(throughAt, DateTime.toDateUtc)),
    },
  });

  yield* Effect.when(
    db.$executeRaw(Prisma.sql`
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
    `),
    () => Array.isNonEmptyReadonlyArray(rows),
  );
});
