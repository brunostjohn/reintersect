import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryRevertChange } from "@reintersect/story-doc";
import type { SegmentFrame } from "./segmentStream.ts";
import type { StoryAgentRunError, StoryAgentRunRecord } from "./types.ts";
import { Array, Clock, Effect, Option, Record, Ref } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { addCostUsd } from "#stories/model/cost";
import { loadStoryTaskRoute } from "#stories/model/routes";
import { evidenceContent, hasDiscordContent } from "#stories/write/discordContent";
import { makeStoryEvidenceRegistry } from "#stories/write/registry";
import { NO_RUN_METRICS } from "./analytics.ts";
import { gatherInteractiveContext, readInteractiveStory } from "./context.ts";
import { StoryAgentWriteRejectedError } from "./errors.ts";
import { agentPromptAttrs, locateStoryNode, withPromptState } from "./nodes.ts";
import { STORY_SEGMENT_PROMPT_VERSION, segmentPrompt } from "./prompt.ts";
import { StoryInteractiveReads } from "./reads.ts";
import { markStreaming } from "./runState.ts";
import { commitSegment, finishSegment, rejectedReason } from "./segmentCommit.ts";
import { streamSegment } from "./segmentStream.ts";
import { StoryRunOutcome } from "./types.ts";
import { appliedOp, rejectionOf, writeRunOps } from "./writes.ts";

export const STORY_RETRY_TEMPERATURE = 0.9;

export interface RunSegmentOptions {
  readonly run: StoryAgentRunRecord;
  readonly gate: StoryGate | null;
  readonly startedAt: number;
  readonly previousAnswer: Option.Option<string>;
}

const failed = (reason: StoryAgentRunError) =>
  StoryRunOutcome.Failed({ reason, metrics: NO_RUN_METRICS });

interface FrameWriterOptions {
  readonly run: StoryAgentRunRecord;
  readonly gate: StoryGate | null;
  readonly promptBlockId: string;
}

const frameWriter =
  ({ run, gate, promptBlockId }: FrameWriterOptions) =>
  ({ seq, text }: SegmentFrame) =>
    writeRunOps({
      run,
      writeId: `${run.id}:frame:${seq}`,
      passGate: gate,
      revisionId: null,
      ops: [
        {
          _tag: "streamText",
          streamId: run.id,
          after: { blockId: promptBlockId },
          seq,
          text,
          done: false,
        },
      ],
      durability: "applied",
    }).pipe(
      Effect.flatMap((result) =>
        Option.match(rejectionOf(result, 0), {
          onNone: () => Effect.void,
          onSome: (reason) =>
            Effect.fail(new StoryAgentWriteRejectedError({ storyId: run.storyId, reason })),
        }),
      ),
    );

const askedHashOf = (inverse: ReadonlyArray<StoryRevertChange>) =>
  Array.findFirst(inverse, (change) =>
    change._tag === "restoreBlock" ? Option.some(change.expectedHash) : Option.none(),
  );

export const runSegment = Effect.fn("stories.interactive.segment")(function* ({
  run,
  gate,
  startedAt,
  previousAnswer,
}: RunSegmentOptions) {
  const reads = yield* StoryInteractiveReads;

  const { organizationId } = run.story;
  const { promptBlockId } = run;

  if (promptBlockId === null) return failed("blockMissing");

  const story = yield* readInteractiveStory({ organizationId, storyId: run.storyId, gate });
  const prompt = Option.filter(locateStoryNode(story.read, promptBlockId), ({ node }) =>
    Option.exists(
      agentPromptAttrs(node),
      ({ state, runId }) =>
        state === "draft" || (runId !== null && (runId === run.id || runId === run.retryOfRunId)),
    ),
  );

  if (Option.isNone(prompt)) return failed("blockMissing");
  if (prompt.value.gate !== gate) return failed("gateChanged");

  const asked = yield* writeRunOps({
    run,
    writeId: `${run.id}:ask`,
    passGate: gate,
    revisionId: null,
    ops: [
      {
        _tag: "replaceBlock",
        blockId: promptBlockId,
        expectedHash: prompt.value.hash,
        block: withPromptState({
          node: prompt.value.node,
          runId: run.id,
          askedByMemberId: run.memberId,
        }),
      },
    ],
    durability: "applied",
  });
  const askedHash = Option.flatMap(appliedOp(asked, 0), ({ inverse }) => askedHashOf(inverse));

  if (Option.isNone(askedHash)) return failed(rejectedReason(rejectionOf(asked, 0)));

  const context = yield* gatherInteractiveContext(story);
  const registry = yield* makeStoryEvidenceRegistry(context.ctx.evidence);
  const privateReads = yield* Ref.make(false);
  const prepared = yield* reads.prepare({
    organizationId,
    storyId: run.storyId,
    pass: story.pass,
    ctx: context.ctx,
    instruction: run.instruction,
    registry,
    privateReads,
  });
  const evidence = yield* registry.evidence;
  const discord = yield* hasDiscordContent(evidenceContent(evidence.values()));
  const privacy = prepared.privacy || discord;
  const route = yield* loadStoryTaskRoute("segment");
  const promptOptions = {
    context,
    promptBlockId,
    instruction: run.instruction,
    previousAnswer,
    tools: Record.size(prepared.readTools) > 0,
  };

  if (!(yield* markStreaming(run.id))) return StoryRunOutcome.Stopped();

  const drafted = yield* streamSegment({
    organizationId,
    storyId: run.storyId,
    route,
    prompt: segmentPrompt(promptOptions),
    readTools: prepared.readTools,
    temperature: Option.liftPredicate(STORY_RETRY_TEMPERATURE, () => run.retryOfRunId !== null),
    scope: { evidence: registry.evidence, covered: context.ctx.covered },
    privacy,
    privateReads,
    frame: frameWriter({ run, gate, promptBlockId }),
  }).pipe(withAiPrivacyWhen(privacy));

  const ctx = { ...context.ctx, evidence: yield* registry.evidence };
  const finished = yield* finishSegment({
    run,
    drafted,
    ctx,
    promptOptions,
    privacy: privacy || (yield* Ref.get(privateReads)),
  }).pipe(withAiPrivacyWhen(privacy));

  if (Option.isNone(finished)) return failed("model");

  const now = yield* Clock.currentTimeMillis;

  return yield* Option.match(
    Option.liftPredicate(finished.value.paragraphs, Array.isNonEmptyArray),
    {
      onNone: () => Effect.succeed(StoryRunOutcome.Empty({ metrics: NO_RUN_METRICS })),
      onSome: (paragraphs) =>
        commitSegment({
          run,
          gate,
          audience: story.facts.audience,
          promptBlockId,
          askedHash: askedHash.value,
          ctx,
          paragraphs,
          firstTextAt: drafted.firstFrameAt,
          voiceRewritten: finished.value.voiceRewritten,
          call: {
            model: drafted.model,
            promptVersion: STORY_SEGMENT_PROMPT_VERSION,
            costUsd: Option.getOrNull(addCostUsd(drafted.costUsd, finished.value.costUsd)),
            latencyMs: now - startedAt,
            steps: drafted.steps,
            toolCalls: drafted.toolCalls,
            repaired: finished.value.repaired,
          },
        }),
    },
  );
});
