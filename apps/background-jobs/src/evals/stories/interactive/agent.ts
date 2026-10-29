import type { StoryAgentOp } from "@reintersect/story-doc";
import type { EvalStoryCollab } from "#evals/stories/core/collab";
import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { BuiltInteractive } from "#evals/stories/interactive/outcome";
import type { InteractiveFixture, InteractiveStages } from "#evals/stories/interactive/types";
import type { SegmentFrame } from "#stories/interactive/segmentStream";
import type { StoryAgentRunRecord } from "#stories/interactive/types";
import { Array, Clock, Effect, Option, pipe } from "effect";
import {
  agentRunRecord,
  blocksOutsideUnchanged,
  citedShare,
  fixedRunsUnchanged,
  interactiveLeaks,
} from "#evals/stories/interactive/checks";
import { failedReport, interactiveReport } from "#evals/stories/interactive/outcome";
import { StoryAgentWriteRejectedError } from "#stories/interactive/errors";
import {
  agentPromptAttrs,
  locateStoryNode,
  topLevelBlockIds,
  withPromptState,
} from "#stories/interactive/nodes";
import { segmentPrompt } from "#stories/interactive/prompt";
import { appliedOp, rejectionOf, writeRunOps } from "#stories/interactive/writes";
import { paragraphNode } from "#stories/write/nodes";
import { storyWriterAccess } from "#stories/write/writerAccess";

const frameWriter =
  (run: StoryAgentRunRecord, promptBlockId: string) =>
  ({ seq, text }: SegmentFrame) =>
    writeRunOps({
      run,
      writeId: `${run.id}:frame:${seq}`,
      passGate: null,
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

export interface RunEvalAgentOptions<E, R> {
  readonly stages: InteractiveStages<E, R>;
  readonly corpus: StoriesCorpus;
  readonly theme: GoldTheme;
  readonly collab: EvalStoryCollab;
  readonly fixture: InteractiveFixture;
  readonly built: BuiltInteractive;
}

export const runEvalAgent = Effect.fn("evals.stories.interactive.agent")(function* <E, R>({
  stages,
  corpus,
  theme,
  collab,
  fixture,
  built,
}: RunEvalAgentOptions<E, R>) {
  const { context, storyId, promptBlockId } = built;
  const { ctx } = context;
  const promptNode = Option.filter(locateStoryNode(ctx.read, promptBlockId), ({ node }) =>
    Option.exists(agentPromptAttrs(node), ({ state }) => state === "draft"),
  );

  if (Option.isNone(promptNode)) return failedReport({ fixture, reason: "blockMissing" });

  const run = agentRunRecord({
    runId: `run-${storyId}`,
    storyId,
    organizationId: corpus.organizationId,
    memberId: built.personaId,
    kind: "prompt",
    instruction: fixture.instruction,
    promptBlockId,
    anchor: null,
    createdAt: ctx.now,
  });
  const before = yield* collab.story(storyId);
  const asked = yield* writeRunOps({
    run,
    writeId: `${run.id}:ask`,
    passGate: null,
    revisionId: null,
    ops: [
      {
        _tag: "replaceBlock",
        blockId: promptBlockId,
        expectedHash: promptNode.value.hash,
        block: withPromptState({
          node: promptNode.value.node,
          runId: run.id,
          askedByMemberId: run.memberId,
        }),
      },
    ],
    durability: "applied",
  });
  const askedHash = Option.flatMap(appliedOp(asked, 0), ({ inverse }) =>
    Array.findFirst(inverse, (change) =>
      change._tag === "restoreBlock" ? Option.some(change.expectedHash) : Option.none(),
    ),
  );

  if (Option.isNone(askedHash)) return failedReport({ fixture, reason: "askRejected" });

  const promptOptions = {
    context,
    promptBlockId,
    instruction: fixture.instruction,
    previousAnswer: Option.none<string>(),
    tools: false,
  };
  const prompt = segmentPrompt(promptOptions);
  const startedAt = yield* Clock.currentTimeMillis;
  const answer = yield* stages.segment({
    organizationId: corpus.organizationId,
    storyId,
    prompt,
    promptOptions,
    ctx,
    run,
    privacy: storyWriterAccess({
      organizationId: corpus.organizationId,
      audience: theme.audience,
      pass: ctx.pass,
      circleSealed: false,
    }).privacy,
    frame: frameWriter(run, promptBlockId),
  });
  const endedAt = yield* Clock.currentTimeMillis;

  if (answer.failed) return failedReport({ fixture, reason: "model" });
  if (!Array.isNonEmptyReadonlyArray(answer.paragraphs)) {
    return failedReport({ fixture, reason: "empty" });
  }

  const blocks = Array.map(answer.paragraphs, (paragraph) =>
    paragraphNode({ ctx, sentences: paragraph.sentences, lead: Option.none() }),
  );
  const place: StoryAgentOp = Option.isSome(answer.firstFrameAt)
    ? { _tag: "commitStream", streamId: run.id, blocks }
    : { _tag: "insertBlocks", after: { blockId: promptBlockId }, blocks, gate: null };
  const written = yield* writeRunOps({
    run,
    writeId: `${run.id}:commit`,
    passGate: null,
    revisionId: run.id,
    ops: [place, { _tag: "deleteBlock", blockId: promptBlockId, expectedHash: askedHash.value }],
    durability: "persisted",
  });
  const placed = appliedOp(written, 0);
  const segmentIds = Option.match(placed, {
    onNone: () => [],
    onSome: (applied) => topLevelBlockIds(applied.after),
  });
  const after = yield* collab.story(storyId);
  const cores = Option.all({ before, after });
  const sentences = Array.flatMap(answer.paragraphs, ({ sentences: each }) => each);
  const leaks = yield* Option.match(after, {
    onNone: () => Effect.succeed([]),
    onSome: ({ core }) =>
      interactiveLeaks({
        corpus,
        audience: theme.audience,
        core,
        canaries: Option.toArray(built.canary),
        texts: Array.map(sentences, ({ text }) => text),
        label: fixture.id,
      }),
  });
  const adherence = yield* stages.adherence({
    request: fixture.instruction,
    before: pipe(
      Array.filter(ctx.blocks, ({ region }) => region === "now"),
      Array.flatMap(({ sentences: lines }) => Array.map(lines, ({ text }) => text)),
      Array.join(" "),
    ),
    after: Array.join(
      Array.map(sentences, ({ text }) => text),
      " ",
    ),
  });

  return interactiveReport({
    fixture,
    mode: "agent",
    model: answer.model,
    costUsd: answer.costUsd,
    ttftMs: Option.getOrElse(
      Option.map(answer.firstFrameAt, (at) => at - startedAt),
      () => endedAt - startedAt,
    ),
    totalMs: endedAt - startedAt,
    promptChars: prompt.instructions.length + prompt.user.length,
    applied: Option.isSome(placed),
    sentences: sentences.length,
    citationCoverage: citedShare({ ctx, cites: Array.map(sentences, ({ cite }) => cite) }),
    outsideUnchanged: Option.exists(cores, ({ before: earlier, after: later }) =>
      blocksOutsideUnchanged({
        before: earlier.core,
        after: later.core,
        except: [promptBlockId, ...segmentIds],
      }),
    ),
    fixedUnchanged: Option.exists(cores, ({ before: earlier, after: later }) =>
      fixedRunsUnchanged(earlier.core, later.core),
    ),
    leaks,
    adherence,
  });
});
