import type { StoryAudience, StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryRejectReason } from "@reintersect/story-doc";
import type { StoryParagraph } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import type { SegmentPromptOptions } from "./prompt.ts";
import type { StreamedSegment } from "./segmentStream.ts";
import type { StoryAgentRunError, StoryAgentRunRecord, StoryRunCall } from "./types.ts";
import type { StoryAppliedOp } from "./writes.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Match, Option, Schema } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { runStoryTask } from "#stories/task/run";
import { StoryParagraphSchema } from "#stories/write/contract";
import { citationRefs, paragraphNode } from "#stories/write/nodes";
import { captureRunsSuperseded, NO_RUN_METRICS } from "./analytics.ts";
import { citesStillCovered } from "./citedGates.ts";
import { askedPromptOf, topLevelBlockIds } from "./nodes.ts";
import { STORY_SEGMENT_REWRITE_PROMPT_VERSION, segmentRewritePrompt } from "./prompt.ts";
import { gateList } from "./release.ts";
import { newRunRevision, writeRunRevision } from "./revision.ts";
import { settleApplied } from "./runState.ts";
import {
  acceptedParagraphs,
  rewriteProblems,
  SegmentVerdict,
  STORY_SEGMENT_MAX_PARAGRAPHS,
  scrubbedParagraphs,
  segmentCites,
  segmentProblems,
  segmentSentenceCount,
} from "./segmentText.ts";
import { StoryRunOutcome } from "./types.ts";
import { appliedOp, rejectionOf, undoChangesOf, writeRunOps } from "./writes.ts";

const SegmentRewriteSchema = Schema.Struct({
  paragraphs: Schema.Array(StoryParagraphSchema).annotations({
    description: `The whole passage, 1 to ${STORY_SEGMENT_MAX_PARAGRAPHS} paragraphs`,
  }),
});

export const rejectedReason = (reason: Option.Option<StoryRejectReason>) =>
  Match.value(Option.getOrNull(reason)).pipe(
    Match.when("blockChanged", (): StoryAgentRunError => "blockChanged"),
    Match.when("blockNotFound", (): StoryAgentRunError => "blockMissing"),
    Match.orElse((): StoryAgentRunError => "collab"),
  );

export interface FinishSegmentOptions {
  readonly run: StoryAgentRunRecord;
  readonly drafted: StreamedSegment;
  readonly ctx: StoryPassContext;
  readonly promptOptions: SegmentPromptOptions;
  readonly privacy: boolean;
}

export const finishSegment = Effect.fn("stories.interactive.finishSegment")(function* ({
  run,
  drafted,
  ctx,
  promptOptions,
  privacy,
}: FinishSegmentOptions) {
  const accepted = acceptedParagraphs(drafted.judged);
  const problems = segmentProblems(drafted.judged);
  const scope = { evidence: ctx.evidence, covered: ctx.covered };
  const voiceProblems = Array.some(drafted.judged, ({ verdict }) =>
    SegmentVerdict.$match(verdict, {
      Accepted: ({ voice }) => Array.isNonEmptyReadonlyArray(voice),
      Held: () => false,
    }),
  );
  const kept = {
    paragraphs: accepted,
    voiceRewritten: false,
    costUsd: Option.none<number>(),
    repaired: false,
  };

  if (!Array.isNonEmptyReadonlyArray(problems)) return Option.some(kept);

  return yield* runStoryTask({
    task: "segment",
    organizationId: run.story.organizationId,
    storyId: run.storyId,
    schema: SegmentRewriteSchema,
    prompt: segmentRewritePrompt({
      ...promptOptions,
      context: { ...promptOptions.context, ctx },
      draft: drafted.judged,
      problems,
    }),
    problems: ({ paragraphs }) => rewriteProblems(scope, paragraphs),
    promptVersion: STORY_SEGMENT_REWRITE_PROMPT_VERSION,
    privacy,
  }).pipe(
    Effect.map(({ value, costUsd, repaired }) =>
      Option.some({
        paragraphs: scrubbedParagraphs(value.paragraphs),
        voiceRewritten: voiceProblems,
        costUsd: Option.fromNullable(costUsd),
        repaired,
      }),
    ),
    Effect.catchTag("StoryTaskFailedError", (error) =>
      Effect.as(
        Effect.logWarning("Kept the streamed story passage because its rewrite failed", {
          runId: run.id,
          reason: error.reason,
        }),
        Option.liftPredicate(
          kept,
          () => error.reason === "invalid" || Array.isNonEmptyReadonlyArray(accepted),
        ),
      ),
    ),
  );
});

interface RetryPromptDeleteOptions {
  readonly run: StoryAgentRunRecord;
  readonly gate: StoryGate | null;
  readonly promptBlockId: string;
  readonly writeId: string;
}

const retryPromptDelete = Effect.fn("stories.interactive.retryPromptDelete")(function* ({
  run,
  gate,
  promptBlockId,
  writeId,
}: RetryPromptDeleteOptions) {
  const collab = yield* StoryCollabClient;

  const read = yield* collab.read({ storyId: run.storyId, request: { gates: gateList(gate) } });

  return yield* Option.match(askedPromptOf(read, promptBlockId, run.id), {
    onNone: () => Effect.succeed(Array.empty<StoryAppliedOp>()),
    onSome: ({ hash }) =>
      writeRunOps({
        run,
        writeId: `${writeId}:prompt`,
        passGate: gate,
        revisionId: null,
        ops: [{ _tag: "deleteBlock", blockId: promptBlockId, expectedHash: hash }],
        durability: "persisted",
      }).pipe(Effect.map((result) => Option.toArray(appliedOp(result, 0)))),
  });
});

export interface CommitSegmentOptions {
  readonly run: StoryAgentRunRecord;
  readonly gate: StoryGate | null;
  readonly audience: StoryAudience;
  readonly promptBlockId: string;
  readonly askedHash: string;
  readonly ctx: StoryPassContext;
  readonly paragraphs: Array.NonEmptyReadonlyArray<StoryParagraph>;
  readonly firstTextAt: Option.Option<number>;
  readonly voiceRewritten: boolean;
  readonly call: StoryRunCall;
}

export const commitSegment = Effect.fn("stories.interactive.commitSegment")(function* ({
  run,
  gate,
  audience,
  promptBlockId,
  askedHash,
  ctx,
  paragraphs,
  firstTextAt,
  voiceRewritten,
  call,
}: CommitSegmentOptions) {
  const db = yield* PrismaService;

  const cites = segmentCites(paragraphs);
  const stillCovered = yield* citesStillCovered({
    organizationId: run.story.organizationId,
    audience,
    gate,
    sources: Array.map(Array.fromIterable(ctx.evidence.values()), ({ provenance }) => provenance),
  });

  if (!stillCovered) {
    return StoryRunOutcome.Failed({ reason: "gateChanged", metrics: NO_RUN_METRICS });
  }

  const { revisionId, writeId } = newRunRevision();
  const blocks = Array.map(paragraphs, ({ sentences }) =>
    paragraphNode({ ctx, sentences, lead: Option.none() }),
  );
  const place: StoryAgentOp = Option.isSome(firstTextAt)
    ? { _tag: "commitStream", streamId: run.id, blocks }
    : { _tag: "insertBlocks", after: { blockId: promptBlockId }, blocks, gate: null };
  const result = yield* writeRunOps({
    run,
    writeId,
    passGate: gate,
    revisionId,
    ops: [place, { _tag: "deleteBlock", blockId: promptBlockId, expectedHash: askedHash }],
    durability: "persisted",
  });
  const placed = appliedOp(result, 0);

  if (Option.isNone(placed)) {
    return StoryRunOutcome.Failed({
      reason: rejectedReason(rejectionOf(result, 0)),
      metrics: NO_RUN_METRICS,
    });
  }

  const deleted = yield* Option.match(appliedOp(result, 1), {
    onSome: (applied) => Effect.succeed([applied]),
    onNone: () =>
      Effect.if(Option.contains(rejectionOf(result, 1), "blockChanged"), {
        onTrue: () => retryPromptDelete({ run, gate, promptBlockId, writeId }),
        onFalse: () => Effect.succeed(Array.empty<StoryAppliedOp>()),
      }),
  });
  const segmentBlockIds = topLevelBlockIds(placed.value.after);
  const now = yield* Clock.currentTimeMillis;

  const settled = yield* db.$transaction(
    Effect.gen(function* () {
      const won = yield* settleApplied({
        run,
        segmentBlockIds,
        writeIds: [writeId],
        touched: [promptBlockId, ...segmentBlockIds],
      });

      yield* writeRunRevision({
        run,
        revisionId,
        gate,
        targetBlockId: promptBlockId,
        summary: Option.getOrElse(
          Option.map(
            Array.head(Array.flatMap(paragraphs, ({ sentences }) => sentences)),
            ({ text }) => text,
          ),
          () => "",
        ),
        call,
        written: [
          { opKind: place._tag, applied: placed.value, evidence: citationRefs(ctx, cites) },
          ...Array.map(deleted, (applied) => ({ opKind: "deleteBlock", applied, evidence: [] })),
        ],
        undo: Option.map(
          undoChangesOf({ writeId, applied: [placed.value, ...deleted] }),
          (changes) => ({
            writeId,
            passGate: gate,
            changes,
          }),
        ),
      }).pipe(Effect.when(() => won.applied));

      return won;
    }),
  );

  yield* captureRunsSuperseded(settled.interruptedRunIds);

  if (!settled.applied) {
    yield* Effect.logWarning("A story passage was written after its run had moved on", {
      runId: run.id,
    });

    return StoryRunOutcome.Stopped();
  }

  return StoryRunOutcome.Applied({
    segmentBlockIds,
    writeIds: [writeId],
    metrics: {
      sentences: segmentSentenceCount(paragraphs),
      citations: cites.length,
      firstTextAt: Option.orElse(firstTextAt, () => Option.some(now)),
      voiceRewritten,
    },
  });
});
