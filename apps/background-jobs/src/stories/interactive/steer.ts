import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryAgentRunError, StoryAgentRunRecord } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { visibleBlockHash } from "@reintersect/story-doc";
import {
  STORY_GATE_MARK,
  StoryPassageAnchorSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { runStoryTask } from "#stories/task/run";
import { evidenceContent, hasDiscordContent } from "#stories/write/discordContent";
import { rebuildSegments } from "#stories/write/markedSegments";
import { withoutMarkers } from "#stories/write/markedText";
import { citationRefs, sentenceRuns } from "#stories/write/nodes";
import { storyWriterAccess } from "#stories/write/writerAccess";
import { scrubDashes } from "#voice/scrub";
import { captureRunsSuperseded, NO_RUN_METRICS } from "./analytics.ts";
import { citesStillCovered } from "./citedGates.ts";
import { gatherInteractiveContext, readInteractiveStory } from "./context.ts";
import { locateStoryNode } from "./nodes.ts";
import { newRunRevision, writeRunRevision } from "./revision.ts";
import { markStreaming, settleApplied } from "./runState.ts";
import { rejectedReason } from "./segmentCommit.ts";
import { steerProblems } from "./steerProblems.ts";
import {
  passageEvidence,
  STORY_STEER_PROMPT_VERSION,
  StorySteerRewriteSchema,
  steerMode,
  steerPrompt,
} from "./steerPrompt.ts";
import { isSteerableBlock, locatePassage } from "./steerText.ts";
import { StoryRunOutcome } from "./types.ts";
import { appliedOp, rejectionOf, undoChangesOf, writeRunOps } from "./writes.ts";

export interface RunSteerOptions {
  readonly run: StoryAgentRunRecord;
  readonly gate: StoryGate | null;
  readonly previousAnswer: Option.Option<string>;
}

const failed = (reason: StoryAgentRunError) =>
  StoryRunOutcome.Failed({ reason, metrics: NO_RUN_METRICS });

const withGateMark = (nodes: ReadonlyArray<StoryNodeJson>, gate: StoryGate) =>
  Array.map(
    nodes,
    (node): StoryNodeJson =>
      node.type === "text"
        ? { ...node, marks: [...(node.marks ?? []), { type: STORY_GATE_MARK, attrs: { gate } }] }
        : node,
  );

export const runSteer = Effect.fn("stories.interactive.steer")(function* ({
  run,
  gate,
  previousAnswer,
}: RunSteerOptions) {
  const db = yield* PrismaService;

  const { organizationId } = run.story;
  const anchor = Schema.decodeUnknownOption(StoryPassageAnchorSchema)(run.anchor);

  if (Option.isNone(anchor)) return failed("blockMissing");

  const { blockId } = anchor.value;
  const story = yield* readInteractiveStory({ organizationId, storyId: run.storyId, gate });
  const target = Option.filter(locateStoryNode(story.read, blockId), ({ node }) =>
    isSteerableBlock(node),
  );

  if (Option.isNone(target)) return failed("blockMissing");
  if (target.value.gate !== null && target.value.gate !== gate) return failed("gateChanged");

  const gates = { passGate: gate, sectionGate: target.value.gate };
  const passage = locatePassage({ block: target.value.node, anchor: anchor.value, gates });

  if (Option.isNone(passage)) return failed("blockChanged");

  const context = yield* gatherInteractiveContext(story);
  const mode = steerMode(passage.value);
  const evidence = passageEvidence(context.ctx, passage.value);
  const access = storyWriterAccess({
    organizationId,
    audience: story.facts.audience,
    pass: story.pass,
    circleSealed: false,
  });
  const discord = yield* hasDiscordContent(evidenceContent(evidence.values()));
  const privacy = access.privacy || discord;

  if (!(yield* markStreaming(run.id))) return StoryRunOutcome.Stopped();

  const rewrite = yield* runStoryTask({
    task: "steer",
    organizationId,
    storyId: run.storyId,
    schema: StorySteerRewriteSchema,
    prompt: steerPrompt({
      context,
      blockId,
      passage: passage.value,
      mode,
      evidence,
      instruction: run.instruction,
      previousAnswer,
    }),
    problems: steerProblems({
      scope: { evidence, covered: context.ctx.covered },
      mode,
      passage: passage.value,
      instruction: run.instruction,
    }),
    promptVersion: STORY_STEER_PROMPT_VERSION,
    privacy,
  }).pipe(
    withAiPrivacyWhen(privacy),
    Effect.map((solved) => ({ _tag: "Solved" as const, solved })),
    Effect.catchTag("StoryTaskFailedError", ({ reason }) =>
      Effect.succeed({ _tag: "Failed" as const, reason }),
    ),
  );

  if (rewrite._tag === "Failed") return failed(rewrite.reason === "invalid" ? "invalid" : "model");

  const { value, costUsd, latencyMs, repaired, model } = rewrite.solved;

  if (!value.changed) return StoryRunOutcome.Empty({ metrics: NO_RUN_METRICS });

  const sentences = Array.map(value.sentences, (sentence) => ({
    ...sentence,
    text: scrubDashes(sentence.text),
  }));
  const runs = sentenceRuns(context.ctx, sentences);
  const segments = rebuildSegments({
    marked: passage.value,
    runs: Option.match(
      Option.filter(Option.fromNullable(gate), (own) => own !== target.value.gate),
      { onNone: () => runs, onSome: (own) => withGateMark(runs, own) },
    ),
  });

  if (Option.isNone(segments)) return failed("invalid");

  const stillCovered = yield* citesStillCovered({
    organizationId,
    audience: story.facts.audience,
    gate,
    sources: Array.map(
      [
        ...Array.fromIterable(context.ctx.evidence.values()),
        ...Array.fromIterable(evidence.values()),
      ],
      ({ provenance }) => provenance,
    ),
  });

  if (!stillCovered) return failed("gateChanged");

  const { revisionId, writeId } = newRunRevision();
  const result = yield* writeRunOps({
    run,
    writeId,
    passGate: gate,
    revisionId,
    ops: [
      {
        _tag: "replaceSegments",
        blockId,
        expectedHash: visibleBlockHash(target.value.node, gates),
        segments: segments.value,
      },
    ],
    durability: "persisted",
  });
  const replaced = appliedOp(result, 0);

  if (Option.isNone(replaced)) return failed(rejectedReason(rejectionOf(result, 0)));

  const cites = Array.dedupe(Array.flatMap(sentences, ({ cite }) => cite));
  const now = yield* Clock.currentTimeMillis;
  const settled = yield* db.$transaction(
    Effect.gen(function* () {
      const won = yield* settleApplied({
        run,
        segmentBlockIds: [blockId],
        writeIds: [writeId],
        touched: [blockId],
      });

      yield* writeRunRevision({
        run,
        revisionId,
        gate,
        targetBlockId: blockId,
        summary: Option.getOrElse(
          Option.map(
            Option.orElse(Option.map(Option.fromNullable(value.note), scrubDashes), () =>
              Option.map(Array.head(sentences), ({ text }) => text),
            ),
            withoutMarkers,
          ),
          () => "",
        ),
        call: {
          model,
          promptVersion: STORY_STEER_PROMPT_VERSION,
          costUsd,
          latencyMs,
          steps: repaired ? 2 : 1,
          toolCalls: 0,
          repaired,
        },
        written: [
          {
            opKind: "replaceSegments",
            applied: replaced.value,
            evidence: citationRefs(context.ctx, cites),
          },
        ],
        undo: Option.map(undoChangesOf({ writeId, applied: [replaced.value] }), (changes) => ({
          writeId,
          passGate: gate,
          changes,
        })),
      }).pipe(Effect.when(() => won.applied));

      return won;
    }),
  );

  yield* captureRunsSuperseded(settled.interruptedRunIds);

  if (!settled.applied) return StoryRunOutcome.Stopped();

  return StoryRunOutcome.Applied({
    segmentBlockIds: [blockId],
    writeIds: [writeId],
    metrics: {
      sentences: sentences.length,
      citations: cites.length,
      firstTextAt: Option.some(now),
      voiceRewritten: false,
    },
  });
});
