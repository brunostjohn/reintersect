import type { StoryPass, StoryPassContext, StoryTitleView } from "#stories/write/types";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, HashSet, Option, Order, pipe } from "effect";
import {
  indexEvidence,
  readBlockSources,
  titleBlockView,
  toBlockViews,
} from "#stories/write/blockList";
import { gatherEvidence } from "#stories/write/evidence/index";
import { loadPassLabels } from "#stories/write/labels";
import { loadStoryPassFacts, passThroughAt, storyRowGate } from "#stories/write/passes";
import { renderPassBlocks } from "#stories/write/renderBlocks";
import { renderEdits, renderGuidance } from "#stories/write/renderSteering";
import { loadPassScope, passOwns } from "#stories/write/scope";
import { readSeededStory } from "#stories/write/seededRead";
import { storyPassGates } from "#stories/write/simulate";
import { loadSourceFacts } from "#stories/write/sourceFacts";
import { currentSourceGates } from "#stories/write/sourceGates";
import { loadStorySteering } from "#stories/write/steering";
import { loadUnsettledBlockIds } from "#stories/write/unsettled";

export interface BuildPassContextOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly pass: StoryPass;
}

export const buildPassContext = Effect.fn("stories.write.buildPassContext")(function* ({
  organizationId,
  storyId,
  pass,
}: BuildPassContextOptions) {
  const facts = yield* loadStoryPassFacts({ organizationId, storyId });
  const { covered, evidence: feedsEvidence } = yield* loadPassScope({
    organizationId,
    pass,
    coverage: facts.coverage,
    candidateGates: facts.candidateGates,
  });
  const readGates = pipe(
    [
      ...HashSet.toValues(facts.coverage.gates),
      ...storyPassGates(pass),
      ...Array.filter(facts.candidateGates, covered),
    ],
    Array.dedupe,
    Array.sort(Order.string),
  );
  const sources = Array.filter(
    facts.sources,
    ({ state, gateKey }) =>
      state === "active" && Option.exists(storyRowGate(gateKey), (gate) => covered(gate)),
  );
  const evidenceSources = Array.filter(sources, ({ gateKey }) =>
    Option.exists(storyRowGate(gateKey), (gate) => feedsEvidence(gate)),
  );
  const startedAt = DateTime.unsafeFromDate(facts.story.startedAt);
  const since = passThroughAt(facts.revisions, pass);
  const movedSources = Option.match(since, {
    onNone: () => facts.sources.length,
    onSome: (at) =>
      Array.filter(
        facts.sources,
        ({ gateKey, createdAt, stateChangedAt }) =>
          Option.exists(
            storyRowGate(gateKey),
            (gate) => feedsEvidence(gate) && passOwns(pass, gate),
          ) &&
          Array.some([createdAt, stateChangedAt], (changedAt) =>
            Option.exists(Option.fromNullable(changedAt), (each) =>
              DateTime.greaterThan(DateTime.unsafeFromDate(each), at),
            ),
          ),
      ).length,
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.write.pass": pass._tag,
    "stories.write.read_gates": readGates.length,
    "stories.write.covered_sources": sources.length,
    "stories.write.evidence_sources": evidenceSources.length,
  });

  const now = yield* DateTime.now;
  const read = yield* readSeededStory({ storyId, request: { gates: readGates } });
  const evidence = yield* gatherEvidence({
    organizationId,
    storyId,
    pass,
    covered,
    since,
    sources: evidenceSources,
  });
  const sourceGates = yield* currentSourceGates({
    organizationId,
    sources: Array.flatMap(readBlockSources(read), (block) => block.sources),
  });

  const gathered = Array.filter(evidence, ({ gate }) => feedsEvidence(gate));
  const view = toBlockViews({
    read,
    evidenceIndex: indexEvidence(gathered),
    covered,
    audienceGate: StoryAudience.$match(facts.audience, {
      Workspace: () => null,
      Gated: ({ gate }) => gate,
    }),
    undatedAt: startedAt,
    sourceGates,
  });
  const leaked = Array.filter(
    view.blocks,
    ({ gate }) => gate !== null && !Array.contains(readGates, gate),
  );

  yield* Effect.when(
    Effect.dieMessage(
      `Story ${storyId} read blocks outside the pass's gates: ${Array.join(
        Array.map(leaked, ({ blockId }) => blockId),
        ", ",
      )}`,
    ),
    () => Array.isNonEmptyReadonlyArray(leaked),
  );

  const steering = yield* loadStorySteering({ organizationId, storyId, gates: readGates, now });
  const unsettledBlockIds = yield* loadUnsettledBlockIds({ storyId, now });
  const sourceFacts = yield* loadSourceFacts({ organizationId, sources });
  const entries = [...gathered, ...view.anchors];
  const { audienceLabel, labels } = yield* loadPassLabels({
    organizationId,
    audience: facts.audience,
    gates: Array.getSomes(
      Array.map(
        [
          ...readGates,
          ...Array.map(entries, ({ gate }) => gate),
          ...Array.map(view.blocks, ({ gate }) => gate),
        ],
        Option.fromNullable,
      ),
    ),
    memberIds: [
      ...sourceFacts.waitingOnCandidates,
      ...Array.getSomes(
        Array.map(entries, ({ authorMemberId }) => Option.fromNullable(authorMemberId)),
      ),
    ],
  });

  const title: StoryTitleView = {
    ...view.title,
    lastHumanEditAt: Option.liftPredicate(
      DateTime.unsafeFromDate(facts.story.state?.lastEditedAt ?? facts.story.updatedAt),
      () => facts.story.titleSource === "person",
    ),
  };
  const blocks = [
    titleBlockView({
      title,
      owner: facts.story.titleSource === "person" ? "person" : "writer",
    }),
    ...view.blocks,
  ];
  const ctx: StoryPassContext = {
    storyId,
    pass,
    covered,
    evidence: new Map(Array.map(entries, (entry) => [entry.key, entry] as const)),
    blocks,
    title,
    status: {
      phase: facts.story.phase,
      phaseSource: facts.story.phaseSource,
      phaseChangedAt: DateTime.unsafeFromDate(facts.story.phaseChangedAt),
    },
    waitingOnCandidates: new Set(sourceFacts.waitingOnCandidates),
    sourcePhases: sourceFacts.sourcePhases,
    sourceTitles: sourceFacts.sourceTitles,
    deletedSentences: steering.deletedSentences,
    storyStartedAt: startedAt,
    storyCreatedAt: DateTime.unsafeFromDate(facts.story.createdAt),
    now,
    read,
    unsettledBlockIds,
  };

  return {
    ctx,
    since,
    movedSources,
    audienceLabel,
    lastActivityAt: Array.match(
      Array.map(sources, ({ lastActivityAt }) => DateTime.unsafeFromDate(lastActivityAt)),
      {
        onEmpty: () => DateTime.unsafeFromDate(facts.story.lastActivityAt),
        onNonEmpty: ([first, ...rest]) =>
          Array.reduce(rest, first, (latest, at) => DateTime.max(latest, at)),
      },
    ),
    labels,
    renderedBlocks: renderPassBlocks({ blocks, labels, pass }),
    renderedGuidance: renderGuidance(steering.guidance),
    renderedEdits: renderEdits(steering.edits),
  };
});
