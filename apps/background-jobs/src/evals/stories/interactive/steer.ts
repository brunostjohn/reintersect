import type { EvalStoryCollab } from "#evals/stories/core/collab";
import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { BuiltInteractive } from "#evals/stories/interactive/outcome";
import type { InteractiveFixture, InteractiveStages } from "#evals/stories/interactive/types";
import { visibleBlockHash } from "@reintersect/story-doc";
import { Array, Clock, Effect, Either, Option } from "effect";
import {
  agentRunRecord,
  blocksOutsideUnchanged,
  citedShare,
  fixedRunsUnchanged,
  interactiveLeaks,
} from "#evals/stories/interactive/checks";
import { failedReport, interactiveReport } from "#evals/stories/interactive/outcome";
import { StoryCollabClient } from "#stories/collab/client";
import { locateStoryNode } from "#stories/interactive/nodes";
import { steerProblems } from "#stories/interactive/steerProblems";
import {
  passageEvidence,
  STORY_STEER_PROMPT_VERSION,
  StorySteerRewriteSchema,
  steerMode,
  steerPrompt,
} from "#stories/interactive/steerPrompt";
import { isSteerableBlock, locatePassage } from "#stories/interactive/steerText";
import { appliedOp, writeRunOps } from "#stories/interactive/writes";
import { rebuildSegments } from "#stories/write/markedSegments";
import { markedParts, partsText, withoutMarkers } from "#stories/write/markedText";
import { sentenceRuns } from "#stories/write/nodes";
import { storyWriterAccess } from "#stories/write/writerAccess";
import { scrubDashes } from "#voice/scrub";

export interface RunEvalSteerOptions<E, R> {
  readonly stages: InteractiveStages<E, R>;
  readonly corpus: StoriesCorpus;
  readonly theme: GoldTheme;
  readonly collab: EvalStoryCollab;
  readonly fixture: InteractiveFixture;
  readonly built: BuiltInteractive;
}

export const runEvalSteer = Effect.fn("evals.stories.interactive.steer")(function* <E, R>({
  stages,
  corpus,
  theme,
  collab,
  fixture,
  built,
}: RunEvalSteerOptions<E, R>) {
  const client = yield* StoryCollabClient;

  const { context, storyId, targetBlockId } = built;
  const { ctx } = context;
  const target = Option.filter(locateStoryNode(ctx.read, targetBlockId), ({ node }) =>
    isSteerableBlock(node),
  );
  const located = Option.flatMap(Option.all({ target, anchor: built.anchor }), (found) => {
    const sectionGates = { passGate: null, sectionGate: found.target.gate };

    return Option.map(
      locatePassage({ block: found.target.node, anchor: found.anchor, gates: sectionGates }),
      (marked) => ({ ...found, gates: sectionGates, passage: marked }),
    );
  });

  if (Option.isNone(located)) return failedReport({ fixture, reason: "blockMissing" });

  const { passage, gates, anchor } = located.value;
  const mode = steerMode(passage);
  const evidence = passageEvidence(ctx, passage);
  const prompt = steerPrompt({
    context,
    blockId: targetBlockId,
    passage,
    mode,
    evidence,
    instruction: fixture.instruction,
    previousAnswer: Option.none(),
  });
  const before = yield* collab.story(storyId);
  const startedAt = yield* Clock.currentTimeMillis;
  const answer = yield* stages.steer({
    options: {
      task: "steer",
      organizationId: corpus.organizationId,
      storyId,
      schema: StorySteerRewriteSchema,
      prompt,
      problems: steerProblems({
        scope: { evidence, covered: ctx.covered },
        mode,
        passage,
        instruction: fixture.instruction,
      }),
      promptVersion: STORY_STEER_PROMPT_VERSION,
      privacy: storyWriterAccess({
        organizationId: corpus.organizationId,
        audience: theme.audience,
        pass: ctx.pass,
        circleSealed: false,
      }).privacy,
    },
    oracle: {
      sentences: [{ text: passage.text, cite: Array.take(Array.fromIterable(evidence.keys()), 1) }],
      changed: true,
      note: null,
    },
  });
  const endedAt = yield* Clock.currentTimeMillis;

  if (Either.isLeft(answer)) return failedReport({ fixture, reason: answer.left.reason });

  const { value, costUsd, model } = answer.right;
  const sentences = Array.map(value.sentences, (sentence) => ({
    ...sentence,
    text: scrubDashes(sentence.text),
  }));
  const segments = rebuildSegments({ marked: passage, runs: sentenceRuns(ctx, sentences) });

  if (!value.changed) return failedReport({ fixture, reason: "unchanged" });
  if (Option.isNone(segments)) return failedReport({ fixture, reason: "invalid" });

  const run = agentRunRecord({
    runId: `run-${storyId}`,
    storyId,
    organizationId: corpus.organizationId,
    memberId: built.personaId,
    kind: "steer",
    instruction: fixture.instruction,
    promptBlockId: null,
    anchor,
    createdAt: ctx.now,
  });
  const written = yield* writeRunOps({
    run,
    writeId: `${run.id}:steer`,
    passGate: null,
    revisionId: run.id,
    ops: [
      {
        _tag: "replaceSegments",
        blockId: targetBlockId,
        expectedHash: visibleBlockHash(located.value.target.node, gates),
        segments: segments.value,
      },
    ],
    durability: "persisted",
  });
  const after = yield* collab.story(storyId);
  const cores = Option.all({ before, after });
  const rewritten = Array.join(
    Array.map(sentences, ({ text }) => withoutMarkers(text)),
    " ",
  );
  const viewAfter = yield* client.read({ storyId, request: { gates: built.readGates } });
  const blockAfter = Option.map(locateStoryNode(viewAfter, targetBlockId), ({ node }) =>
    partsText(markedParts(node, gates)),
  );
  const leaks = yield* Option.match(after, {
    onNone: () => Effect.succeed([]),
    onSome: ({ core }) =>
      interactiveLeaks({
        corpus,
        audience: theme.audience,
        core,
        canaries: Option.toArray(built.canary),
        texts: [rewritten, ...Option.toArray(Option.fromNullable(value.note))],
        label: fixture.id,
      }),
  });
  const adherence = yield* stages.adherence({
    request: fixture.instruction,
    before: withoutMarkers(passage.ownText),
    after: rewritten,
  });

  return interactiveReport({
    fixture,
    model,
    costUsd,
    ttftMs: endedAt - startedAt,
    totalMs: endedAt - startedAt,
    promptChars: prompt.instructions.length + prompt.user.length,
    applied: Option.isSome(appliedOp(written, 0)),
    sentences: sentences.length,
    citationCoverage:
      mode === "cited"
        ? citedShare({ ctx, cites: Array.map(sentences, ({ cite }) => cite) })
        : null,
    outsideUnchanged:
      Option.exists(cores, ({ before: earlier, after: later }) =>
        blocksOutsideUnchanged({
          before: earlier.core,
          after: later.core,
          except: [targetBlockId],
        }),
      ) &&
      Option.exists(
        blockAfter,
        (text) =>
          text.startsWith(passage.blockText.slice(0, passage.span.start)) &&
          text.endsWith(passage.blockText.slice(passage.span.end)),
      ),
    fixedUnchanged: Option.exists(cores, ({ before: earlier, after: later }) =>
      fixedRunsUnchanged(earlier.core, later.core),
    ),
    leaks,
    adherence,
    mode,
  });
});
