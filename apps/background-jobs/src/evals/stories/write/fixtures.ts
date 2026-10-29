import type { GoldTheme, GoldUnit, StoriesCorpus } from "#evals/stories/corpus/types";
import type { StoryPassBuilt } from "#stories/write/loopTypes";
import type { StoryPassSourceRow } from "#stories/write/passes";
import type { StoryPass, StoryPassContext } from "#stories/write/types";
import { STORY_UNGATED_KEY, StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { Array, DateTime, HashMap, HashSet, Option, Order } from "effect";
import { corpusSourceLabels } from "#evals/stories/corpus/judgeInput";
import { gateReaders } from "#evals/stories/corpus/readers";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { passReaders } from "#evals/stories/leaks/readers";
import { corpusFilterCovered, corpusPassLabels } from "#evals/stories/write/access";
import { corpusEvidence, corpusSourceIndex } from "#evals/stories/write/evidence";
import { checkpointAt, priorStoryState, WRITER_CHECKPOINT_WEEKS } from "#evals/stories/write/prior";
import { titleBlockView } from "#stories/write/blockList";
import { planPasses } from "#stories/write/passes";
import { storyWriterPrompt } from "#stories/write/prompt";
import { renderPassBlocks } from "#stories/write/renderBlocks";
import { audienceCovers, passOwns, passScope, storyCoverage } from "#stories/write/scope";
import { storyPassGate, storyPassGates } from "#stories/write/simulate";

export const WRITER_FIXTURE_VERSION = "2026-10-26.2";

const EMPTY_READ: StoryPassContext["read"] = {
  doc: { type: "doc", content: [] },
  blocks: [],
  coreSeq: 0,
};

export interface WriterFixture {
  readonly id: string;
  readonly seed: number;
  readonly themeId: string;
  readonly week: number;
  readonly pass: StoryPass;
  readonly audience: StoryAudience;
  readonly readers: ReadonlyArray<string>;
  readonly built: StoryPassBuilt;
}

export interface FixtureContext {
  readonly corpus: StoriesCorpus;
  readonly index: ReturnType<typeof corpusSourceIndex>;
  readonly lastActivity: HashMap.HashMap<string, Date>;
  readonly titles: HashMap.HashMap<string, string>;
}

export interface StoryWindow {
  readonly since: Option.Option<DateTime.Utc>;
  readonly until: DateTime.Utc;
}

export const passKey = (pass: StoryPass) =>
  Array.match(storyPassGates(pass), {
    onEmpty: () => STORY_UNGATED_KEY,
    onNonEmpty: (gates) => Array.join(gates, "+"),
  });

export const checkpointWindow = (corpus: StoriesCorpus, checkpoint: number) => ({
  since: Option.map(
    Option.liftPredicate(checkpoint, (index) => index > 0),
    (index) => checkpointAt(corpus, index - 1),
  ),
  until: checkpointAt(corpus, checkpoint),
});

export const fixtureContext = (corpus: StoriesCorpus): FixtureContext => ({
  corpus,
  index: corpusSourceIndex(corpus),
  lastActivity: HashMap.fromIterable(
    Array.map(
      corpusStoryUnits(corpus),
      ({ draft }) => [draft.sourceKey, draft.lastActivityAt] as const,
    ),
  ),
  titles: HashMap.map(corpusSourceLabels(corpus), ({ title }) => title),
});

const unitGate = ({ gate }: GoldUnit) => Option.getOrNull(gate);

export interface StoryFactsOptions {
  readonly context: FixtureContext;
  readonly theme: GoldTheme;
  readonly window: StoryWindow;
}

export const storyFacts = ({ context, theme, window }: StoryFactsOptions) => {
  const until = DateTime.toEpochMillis(window.until);
  const lastActivityOf = (unit: GoldUnit) =>
    Option.getOrElse(
      HashMap.get(context.lastActivity, unit.unitKey),
      () => new Date(unit.startedAtMs),
    );

  return {
    context,
    theme,
    window,
    lastActivityOf,
    members: Array.filter(
      context.corpus.units,
      (unit) =>
        unit.eligible &&
        Option.contains(unit.themeId, theme.id) &&
        lastActivityOf(unit).getTime() < until,
    ),
  };
};

export type StoryFacts = ReturnType<typeof storyFacts>;

export const storyPlan = (facts: StoryFacts) => {
  const candidateGates = Array.dedupe(Array.getSomes(Array.map(facts.members, ({ gate }) => gate)));
  const coverage = storyCoverage({
    audience: facts.theme.audience,
    covered: corpusFilterCovered({
      corpus: facts.context.corpus,
      audience: facts.theme.audience,
      gates: [Option.none(), ...Array.map(candidateGates, (gate) => Option.some(gate))],
    }),
  });
  const sources = Array.map(
    facts.members,
    (unit): StoryPassSourceRow => ({
      gateKey: unit.gateKey,
      state: "active",
      lastActivityAt: facts.lastActivityOf(unit),
      createdAt: facts.lastActivityOf(unit),
      stateChangedAt: null,
    }),
  );
  const previous = Option.map(facts.window.since, DateTime.toDate);
  const revisions = Option.match(previous, {
    onNone: () => [],
    onSome: (throughAt) =>
      Array.map([STORY_UNGATED_KEY, ...candidateGates], (gateKey) => ({ gateKey, throughAt })),
  });

  const readerKeys = HashMap.fromIterable(
    Array.map(
      candidateGates,
      (gate) =>
        [
          gate,
          Array.join(
            Array.sort(Array.dedupe(gateReaders(facts.context.corpus, gate)), Order.string),
            ",",
          ),
        ] as const,
    ),
  );

  return {
    candidateGates,
    coverage,
    passes: planPasses({ coverage, sources, revisions, readerKeys }),
  };
};

export interface PassFixtureOptions {
  readonly facts: StoryFacts;
  readonly plan: ReturnType<typeof storyPlan>;
  readonly pass: StoryPass;
}

export const passScopeOf = ({ facts, plan, pass }: PassFixtureOptions) =>
  passScope({
    coverage: plan.coverage,
    pass,
    gateCovered: Option.match(Option.fromNullable(storyPassGate(pass)), {
      onNone: () => HashSet.empty<StoryGate>(),
      onSome: (lead) =>
        HashSet.fromIterable(
          Array.getSomes(
            corpusFilterCovered({
              corpus: facts.context.corpus,
              audience: StoryAudience.Gated({ gate: lead }),
              gates: Array.map(plan.candidateGates, (candidate) => Option.some(candidate)),
            }),
          ),
        ),
    }),
  });

export const passEvidence = (options: PassFixtureOptions) => {
  const { facts, plan, pass } = options;
  const scope = passScopeOf(options);
  const covered = Array.filter(facts.members, (unit) => scope.covered(unitGate(unit)));
  const fed = Array.filter(covered, (unit) => scope.evidence(unitGate(unit)));
  const fresh = corpusEvidence({
    index: facts.context.index,
    units: fed,
    since: facts.window.since,
    until: Option.some(facts.window.until),
  });
  const readGates = Array.sort(
    Array.dedupe([
      ...HashSet.toValues(plan.coverage.gates),
      ...storyPassGates(pass),
      ...Array.filter(plan.candidateGates, scope.covered),
    ]),
    Order.string,
  );

  return { scope, covered, fed, fresh, readGates };
};

interface CheckpointPassOptions extends PassFixtureOptions {
  readonly checkpoint: number;
}

const passContext = (options: CheckpointPassOptions) => {
  const { facts, plan, checkpoint } = options;
  const evidence = passEvidence(options);
  const prior = priorStoryState({
    corpus: facts.context.corpus,
    index: facts.context.index,
    theme: facts.theme,
    units: Array.filter(evidence.covered, (unit) => audienceCovers(plan.coverage, unitGate(unit))),
    checkpoint,
  });

  return { ...evidence, since: facts.window.since, now: facts.window.until, prior };
};

const passFixture = (options: CheckpointPassOptions) => {
  const { facts, pass, checkpoint } = options;
  const { corpus } = facts.context;
  const { scope, covered, fed, since, now, fresh, prior, readGates } = passContext(options);

  if (!Array.isNonEmptyReadonlyArray(covered)) return Option.none();

  const entries = [...fresh, ...prior.anchors];
  const { audienceLabel, labels } = corpusPassLabels({
    corpus,
    audience: facts.theme.audience,
    gates: [...readGates, ...Array.filterMap(entries, ({ gate }) => Option.fromNullable(gate))],
  });
  const startedAt = DateTime.unsafeMake(
    Math.min(...Array.map(facts.members, ({ startedAtMs }) => startedAtMs)),
  );
  const title = {
    emoji: facts.theme.emoji,
    title: facts.theme.title,
    lastHumanEditAt: Option.none(),
  };
  const blocks = [titleBlockView({ title, owner: "writer" }), ...prior.blocks];
  const movedSources = Option.match(since, {
    onNone: () => facts.members.length,
    onSome: (at) =>
      Array.filter(
        fed,
        (unit) =>
          passOwns(pass, unitGate(unit)) &&
          facts.lastActivityOf(unit).getTime() > DateTime.toEpochMillis(at),
      ).length,
  });

  const ctx: StoryPassContext = {
    storyId: `story-${corpus.seed}-${facts.theme.id}`,
    pass,
    covered: scope.covered,
    evidence: new Map(Array.map(entries, (entry) => [entry.key, entry] as const)),
    blocks,
    title,
    status: { phase: "discussing", phaseSource: "machine", phaseChangedAt: startedAt },
    waitingOnCandidates: new Set(),
    sourcePhases: [],
    sourceTitles: Array.filterMap(covered, ({ unitKey }) =>
      HashMap.get(facts.context.titles, unitKey),
    ),
    deletedSentences: [],
    storyStartedAt: startedAt,
    storyCreatedAt: checkpointAt(corpus, 0),
    now,
    read: EMPTY_READ,
    unsettledBlockIds: new Set(),
  };
  const built: StoryPassBuilt = {
    ctx,
    since,
    movedSources,
    audienceLabel,
    lastActivityAt: DateTime.unsafeMake(
      Math.max(...Array.map(covered, (unit) => facts.lastActivityOf(unit).getTime())),
    ),
    labels,
    renderedBlocks: renderPassBlocks({ blocks, labels, pass }),
    renderedGuidance: "",
    renderedEdits: "",
  };
  const week = WRITER_CHECKPOINT_WEEKS[checkpoint];
  const ownFresh = Array.filter(fresh, ({ gate }) => passOwns(pass, gate));
  const idle = Option.isSome(since) && ownFresh.length + movedSources === 0;

  return Option.liftPredicate(
    {
      id: `${corpus.seed}:${facts.theme.id}:w${week}:${passKey(pass)}`,
      seed: corpus.seed,
      themeId: facts.theme.id,
      week,
      pass,
      audience: facts.theme.audience,
      readers: passReaders({ corpus, audience: facts.theme.audience, pass }),
      built,
    } satisfies WriterFixture,
    () => !idle,
  );
};

export const writerFixtures = (corpus: StoriesCorpus) => {
  const context = fixtureContext(corpus);

  return Array.flatMap(corpus.themes, (theme) =>
    Array.flatMap(Array.range(0, WRITER_CHECKPOINT_WEEKS.length - 1), (checkpoint) => {
      const facts = storyFacts({
        context,
        theme,
        window: checkpointWindow(corpus, checkpoint),
      });

      if (!Array.isNonEmptyReadonlyArray(facts.members)) return [];

      const plan = storyPlan(facts);

      return Array.filterMap(plan.passes, (pass) => passFixture({ facts, plan, pass, checkpoint }));
    }),
  );
};

export const writerPromptChars = ({ built }: WriterFixture) => {
  const prompt = storyWriterPrompt({ ...built, tools: false });

  return prompt.instructions.length + prompt.user.length;
};
