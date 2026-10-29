import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { LongitudinalStoryState } from "#evals/stories/longitudinal/types";
import type { FixtureContext, StoryWindow, WriterFixture } from "#evals/stories/write/fixtures";
import type { EvidenceDraft } from "#stories/write/evidence/types";
import type { StoryPassBuilt } from "#stories/write/loopTypes";
import type { StoryPass, StoryPassContext } from "#stories/write/types";
import { StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, HashMap, Option } from "effect";
import { DAY_MS } from "#evals/stories/corpus/compose";
import { passReaders } from "#evals/stories/leaks/readers";
import { passSteering, steeringChangesSince } from "#evals/stories/longitudinal/steering";
import { corpusPassLabels } from "#evals/stories/write/access";
import { corpusEvidenceDrafts } from "#evals/stories/write/evidence";
import { passEvidence, passKey, storyFacts, storyPlan } from "#evals/stories/write/fixtures";
import { StoryCollabClient } from "#stories/collab/client";
import { indexEvidence, titleBlockView, toBlockViews } from "#stories/write/blockList";
import { keyEvidence } from "#stories/write/evidence/rank";
import { nothingNew } from "#stories/write/idle";
import { renderPassBlocks } from "#stories/write/renderBlocks";
import { renderEdits, renderGuidance } from "#stories/write/renderSteering";
import { passOwns } from "#stories/write/scope";

export const LONGITUDINAL_WEEK_MS = 7 * DAY_MS;

export const weekEndMs = (corpus: StoriesCorpus, week: number) =>
  corpus.startMs + week * LONGITUDINAL_WEEK_MS;

export interface WeekWindowOptions {
  readonly corpus: StoriesCorpus;
  readonly week: number;
  readonly fresh: boolean;
}

export const weekWindow = ({ corpus, week, fresh }: WeekWindowOptions) => ({
  since: Option.map(
    Option.liftPredicate(week, (each) => each > 1 && !fresh),
    (each) => DateTime.unsafeMake(weekEndMs(corpus, each - 1)),
  ),
  until: DateTime.unsafeMake(weekEndMs(corpus, week)),
});

export const longitudinalStoryId = (corpus: StoriesCorpus, theme: GoldTheme) =>
  `story-${corpus.seed}-${theme.id}`;

export const audienceGateOf = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => null,
    Gated: ({ gate }) => gate,
  });

export interface WeekPlanOptions {
  readonly context: FixtureContext;
  readonly theme: GoldTheme;
  readonly week: number;
  readonly fresh: boolean;
}

export const weekPlan = ({ context, theme, week, fresh }: WeekPlanOptions) => {
  const facts = storyFacts({
    context,
    theme,
    window: weekWindow({ corpus: context.corpus, week, fresh }),
  });

  return { facts, plan: storyPlan(facts) };
};

export type WeekPlan = ReturnType<typeof weekPlan>;

export interface BuildWeekPassOptions {
  readonly theme: GoldTheme;
  readonly week: number;
  readonly planned: WeekPlan;
  readonly pass: StoryPass;
  readonly state: LongitudinalStoryState;
  readonly injected: ReadonlyArray<EvidenceDraft>;
  readonly skipIdle: boolean;
}

const inWindow = (window: StoryWindow, at: DateTime.Utc) =>
  Option.match(window.since, {
    onNone: () => true,
    onSome: (since) => DateTime.greaterThan(at, since),
  }) && DateTime.lessThanOrEqualTo(at, window.until);

export const buildWeekPass = Effect.fn("evals.stories.longitudinal.buildPass")(function* ({
  theme,
  week,
  planned,
  pass,
  state,
  injected,
  skipIdle,
}: BuildWeekPassOptions) {
  const collab = yield* StoryCollabClient;

  const { facts, plan } = planned;
  const { corpus } = facts.context;
  const { window } = facts;
  const evidence = passEvidence({ facts, plan, pass });

  if (!Array.isNonEmptyReadonlyArray(evidence.covered)) return Option.none<WriterFixture>();

  const fresh = keyEvidence([
    ...corpusEvidenceDrafts({
      index: facts.context.index,
      units: evidence.fed,
      since: window.since,
      until: Option.some(window.until),
    }),
    ...Array.filter(
      injected,
      (draft) => evidence.scope.evidence(draft.gate) && inWindow(window, draft.at),
    ),
  ]);
  const read = yield* collab.read({
    storyId: state.storyId,
    request: { gates: evidence.readGates },
  });
  const startedAt = DateTime.unsafeMake(state.startedAtMs);
  const view = toBlockViews({
    read,
    evidenceIndex: indexEvidence(fresh),
    covered: evidence.scope.covered,
    audienceGate: audienceGateOf(theme.audience),
    undatedAt: startedAt,
  });
  const steering = passSteering({
    steering: state.steering,
    gates: evidence.readGates,
    now: window.until,
  });
  const entries = [...fresh, ...view.anchors];
  const { audienceLabel, labels } = corpusPassLabels({
    corpus,
    audience: theme.audience,
    gates: Array.getSomes(
      Array.map(
        [
          ...evidence.readGates,
          ...Array.map(entries, ({ gate }) => gate),
          ...Array.map(view.blocks, ({ gate }) => gate),
        ],
        (gate: StoryGate | null) => Option.fromNullable(gate),
      ),
    ),
  });
  const title = { ...view.title, lastHumanEditAt: Option.none() };
  const blocks = [titleBlockView({ title, owner: "writer" }), ...view.blocks];
  const movedSources = Option.match(window.since, {
    onNone: () => facts.members.length,
    onSome: (since) =>
      Array.filter(
        evidence.fed,
        (unit) =>
          passOwns(pass, Option.getOrNull(unit.gate)) &&
          facts.lastActivityOf(unit).getTime() > DateTime.toEpochMillis(since),
      ).length,
  });
  const ctx: StoryPassContext = {
    storyId: state.storyId,
    pass,
    covered: evidence.scope.covered,
    evidence: new Map(Array.map(entries, (entry) => [entry.key, entry] as const)),
    blocks,
    title,
    status: {
      phase: state.status.phase,
      phaseSource: state.status.phaseSource,
      phaseChangedAt: state.status.phaseChangedAt,
    },
    waitingOnCandidates: new Set(),
    sourcePhases: [],
    sourceTitles: Array.filterMap(evidence.covered, ({ unitKey }) =>
      HashMap.get(facts.context.titles, unitKey),
    ),
    deletedSentences: steering.deletedSentences,
    storyStartedAt: startedAt,
    storyCreatedAt: DateTime.unsafeMake(weekEndMs(corpus, state.startWeek)),
    now: window.until,
    read,
    unsettledBlockIds: new Set(),
  };
  const built: StoryPassBuilt = {
    ctx,
    since: window.since,
    movedSources,
    audienceLabel,
    lastActivityAt: DateTime.unsafeMake(
      Math.max(...Array.map(evidence.covered, (unit) => facts.lastActivityOf(unit).getTime())),
    ),
    labels,
    renderedBlocks: renderPassBlocks({ blocks, labels, pass }),
    renderedGuidance: renderGuidance(steering.guidance),
    renderedEdits: renderEdits(steering.edits),
  };
  const idle = Option.exists(window.since, (since) =>
    nothingNew({
      evidence: Array.filter(fresh, ({ gate }) => passOwns(pass, gate)).length,
      sources: movedSources,
      ...steeringChangesSince({
        steering: state.steering,
        covered: evidence.scope.covered,
        since,
      }),
    }),
  );

  return Option.liftPredicate(
    {
      id: `long:${corpus.seed}:${theme.id}:w${week}:${passKey(pass)}`,
      seed: corpus.seed,
      themeId: theme.id,
      week,
      pass,
      audience: theme.audience,
      readers: passReaders({ corpus, audience: theme.audience, pass }),
      built,
    } satisfies WriterFixture,
    () => !(skipIdle && idle),
  );
});
