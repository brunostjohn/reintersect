import type { EvalStoryCollab } from "#evals/stories/core/collab";
import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { InteractiveFixture } from "#evals/stories/interactive/types";
import type { LongitudinalStoryState } from "#evals/stories/longitudinal/types";
import type { FixtureContext, WriterFixture } from "#evals/stories/write/fixtures";
import type { InteractiveContext } from "#stories/interactive/context";
import { createTextAnchor } from "@reintersect/tiptap/isomorphic";
import { Array, DateTime, Effect, HashSet, Option, Order } from "effect";
import {
  appendGatedRun,
  insertAgentPrompt,
  insertPersonParagraph,
} from "#evals/stories/core/person";
import { STORIES_WEEKS } from "#evals/stories/corpus/generator";
import { audienceReaders } from "#evals/stories/leaks/readers";
import { applyEvalPass } from "#evals/stories/longitudinal/apply";
import { buildWeekPass, weekEndMs } from "#evals/stories/longitudinal/context";
import { personName } from "#evals/stories/longitudinal/inject";
import { longitudinalOracleResult } from "#evals/stories/longitudinal/oracle";
import {
  personEditTexts,
  privateRunCanary,
  privateRunGate,
  privateRunText,
  regionParagraphs,
} from "#evals/stories/longitudinal/personEdits";
import { NO_STEERING } from "#evals/stories/longitudinal/steering";
import { storyFacts, storyPlan } from "#evals/stories/write/fixtures";
import { STORY_INTERACTIVE_EVIDENCE_LIMIT } from "#stories/interactive/context";
import { locateStoryNode } from "#stories/interactive/nodes";
import { sentenceSpans } from "#stories/interactive/sentences";
import { STORY_EVIDENCE_KEY_PREFIX } from "#stories/write/evidence/rank";
import { markedParts, partsText } from "#stories/write/markedText";
import { StoryPass } from "#stories/write/types";

export const INTERACTIVE_WEEK = STORIES_WEEKS;

export interface BuildInteractiveOptions {
  readonly corpus: StoriesCorpus;
  readonly context: FixtureContext;
  readonly collab: EvalStoryCollab;
  readonly theme: GoldTheme;
  readonly fixture: InteractiveFixture;
}

const interactivePlan = (context: FixtureContext, theme: GoldTheme) => {
  const facts = storyFacts({
    context,
    theme,
    window: {
      since: Option.none(),
      until: DateTime.unsafeMake(weekEndMs(context.corpus, INTERACTIVE_WEEK)),
    },
  });

  return { facts, plan: storyPlan(facts) };
};

const trimmedEvidence = (fixture: WriterFixture) => {
  const entries = Array.fromIterable(fixture.built.ctx.evidence.values());
  const [fresh, anchors] = Array.partition(
    entries,
    ({ key }) => !key.startsWith(STORY_EVIDENCE_KEY_PREFIX),
  );

  return new Map(
    Array.map(
      [...Array.take(fresh, STORY_INTERACTIVE_EVIDENCE_LIMIT), ...anchors],
      (entry) => [entry.key, entry] as const,
    ),
  );
};

export const buildInteractive = Effect.fn("evals.stories.interactive.build")(function* ({
  corpus,
  context,
  collab,
  theme,
  fixture,
}: BuildInteractiveOptions) {
  const storyId = `interactive-${fixture.id.replaceAll(":", "-")}`;
  const planned = interactivePlan(context, theme);
  const startedAtMs = Math.min(...Array.map(planned.facts.members, (unit) => unit.startedAtMs));
  const personaId = yield* Option.match(Array.head(audienceReaders(corpus, theme.audience)), {
    onNone: () => Effect.dieMessage(`Theme ${theme.id} has no readers to ask for anything`),
    onSome: Effect.succeed,
  });
  const state: LongitudinalStoryState = {
    storyId,
    themeId: theme.id,
    startWeek: INTERACTIVE_WEEK,
    startedAtMs,
    personaId,
    steering: NO_STEERING,
    status: {
      phase: "discussing",
      phaseSource: "machine",
      phaseChangedAt: DateTime.unsafeMake(startedAtMs),
      waitingOnMemberIds: [],
    },
    privateRuns: [],
    protectedBlocks: [],
    contradictions: [],
    injections: [],
    nowChangedAt: Option.none(),
  };
  const readPass = buildWeekPass({
    theme,
    week: INTERACTIVE_WEEK,
    planned,
    pass: StoryPass.Audience(),
    state,
    injected: [],
    skipIdle: false,
  });
  const at = weekEndMs(corpus, INTERACTIVE_WEEK - 1);
  const personBlockId = `person-${storyId}`;
  const promptBlockId = `prompt-${storyId}`;

  yield* collab.seed({ storyId, emoji: theme.emoji, title: theme.title });

  const seeded = yield* readPass;

  yield* Effect.transposeMapOption(seeded, (built) =>
    applyEvalPass({
      result: longitudinalOracleResult(built),
      status: state.status,
      revisionId: storyId,
    }),
  );
  yield* collab.editAsPerson({
    storyId,
    at,
    edit: insertPersonParagraph({
      blockId: personBlockId,
      text: personEditTexts.personBlock(personName(corpus, personaId), theme.title),
    }),
  });

  const story = yield* collab.story(storyId);
  const nowBlock = Option.map(
    Option.flatMap(story, (found) => Array.head(regionParagraphs(found, "now"))),
    ({ blockId }) => blockId,
  );
  const target = fixture.kind === "steerStyle" ? Option.some(personBlockId) : nowBlock;
  const privateGate = Option.filter(privateRunGate(corpus, theme), () => fixture.privateRun);
  const intended = Option.map(privateGate, (gate) => privateRunCanary(theme.id, gate));
  const planted = yield* Effect.transposeMapOption(
    Option.all({ blockId: target, gate: privateGate, run: intended }),
    ({ blockId, gate, run }) =>
      collab.editAsPerson({
        storyId,
        at: at + 1,
        edit: appendGatedRun({ blockId, gate, text: privateRunText(run.token) }),
      }),
  );
  const canary = Option.filter(intended, () => Option.contains(planted, true));
  yield* Effect.when(
    collab.editAsPerson({
      storyId,
      at: at + 2,
      edit: insertAgentPrompt({ blockId: promptBlockId, instruction: fixture.instruction }),
    }),
    () => fixture.kind === "agent",
  );

  const final = yield* readPass;

  return yield* Effect.transposeMapOption(
    Option.filter(
      Option.all({ built: final, targetBlockId: target }),
      () => !fixture.privateRun || Option.isSome(canary),
    ),
    ({ built, targetBlockId }) =>
      Effect.sync(() => {
        const located = locateStoryNode(built.built.ctx.read, targetBlockId);
        const anchor = Option.flatMap(located, ({ node, gate }) => {
          const blockText = partsText(markedParts(node, { passGate: null, sectionGate: gate }));

          const spans = sentenceSpans(blockText, { start: 0, end: blockText.length });

          return Option.map(
            Option.all({ first: Array.head(spans), last: Array.last(spans) }),
            ({ first, last }) => ({
              blockId: targetBlockId,
              ...createTextAnchor({ text: blockText, start: first.start, end: last.end }),
            }),
          );
        });
        const interactive: InteractiveContext = {
          ctx: { ...built.built.ctx, evidence: trimmedEvidence(built) },
          labels: built.built.labels,
          readerLabel: built.built.audienceLabel,
          renderedGuidance: built.built.renderedGuidance,
          renderedEdits: built.built.renderedEdits,
        };

        return {
          storyId,
          personaId,
          context: interactive,
          readGates: Array.sort(HashSet.toValues(planned.plan.coverage.gates), Order.string),
          targetBlockId,
          promptBlockId,
          anchor,
          canary,
        };
      }),
  );
});
