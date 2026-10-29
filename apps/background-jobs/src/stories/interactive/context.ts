import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryPassContext, StoryTitleView } from "#stories/write/types";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, HashSet, Option, Order, pipe } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import {
  indexEvidence,
  readBlockSources,
  titleBlockView,
  toBlockViews,
} from "#stories/write/blockList";
import { gatherEvidence } from "#stories/write/evidence/index";
import { loadPassLabels } from "#stories/write/labels";
import { loadStoryPassFacts, storyRowGate } from "#stories/write/passes";
import { gateLabel } from "#stories/write/renderEvidence";
import { renderEdits, renderGuidance } from "#stories/write/renderSteering";
import { loadPassScope } from "#stories/write/scope";
import { currentSourceGates } from "#stories/write/sourceGates";
import { loadStorySteering } from "#stories/write/steering";
import { StoryPass } from "#stories/write/types";

export const STORY_INTERACTIVE_EVIDENCE_LIMIT = 40;

export const interactivePass = (gate: StoryGate | null) =>
  gate === null ? StoryPass.Audience() : StoryPass.Gate({ gate });

export interface ReadInteractiveStoryOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly gate: StoryGate | null;
}

export const readInteractiveStory = Effect.fn("stories.interactive.read")(function* ({
  organizationId,
  storyId,
  gate,
}: ReadInteractiveStoryOptions) {
  const collab = yield* StoryCollabClient;

  const facts = yield* loadStoryPassFacts({ organizationId, storyId });
  const pass = interactivePass(gate);
  const scope = yield* loadPassScope({
    organizationId,
    pass,
    coverage: facts.coverage,
    candidateGates: facts.candidateGates,
  });
  const readGates = pipe(
    [
      ...HashSet.toValues(facts.coverage.gates),
      ...Option.toArray(Option.fromNullable(gate)),
      ...Array.filter(facts.candidateGates, scope.covered),
    ],
    Array.dedupe,
    Array.sort(Order.string),
  );
  const read = yield* collab.read({ storyId, request: { gates: readGates } });
  const leaked = Array.filter(
    read.blocks,
    (entry) => entry.gate !== null && !Array.contains(readGates, entry.gate),
  );

  yield* Effect.when(
    Effect.dieMessage(`Story ${storyId} read blocks outside the run's gates`),
    () => Array.isNonEmptyReadonlyArray(leaked),
  );
  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.interactive.pass": pass._tag,
    "stories.interactive.read_gates": readGates.length,
  });

  return { organizationId, storyId, gate, pass, facts, covered: scope.covered, readGates, read };
});

export type InteractiveStoryRead = Effect.Effect.Success<ReturnType<typeof readInteractiveStory>>;

export const gatherInteractiveContext = Effect.fn("stories.interactive.gather")(function* (
  story: InteractiveStoryRead,
) {
  const { organizationId, storyId, gate, pass, facts, covered, readGates, read } = story;
  const startedAt = DateTime.unsafeFromDate(facts.story.startedAt);
  const sources = Array.filter(
    facts.sources,
    ({ state, gateKey }) =>
      state === "active" &&
      Option.exists(storyRowGate(gateKey), (sourceGate) => covered(sourceGate)),
  );

  const gathered = yield* gatherEvidence({
    organizationId,
    storyId,
    pass,
    covered,
    since: Option.none(),
    sources,
  });
  const sourceGates = yield* currentSourceGates({
    organizationId,
    sources: Array.flatMap(readBlockSources(read), (block) => block.sources),
  });
  const view = toBlockViews({
    read,
    evidenceIndex: indexEvidence(gathered),
    covered,
    audienceGate: StoryAudience.$match(facts.audience, {
      Workspace: () => null,
      Gated: ({ gate: audienceGate }) => audienceGate,
    }),
    undatedAt: startedAt,
    sourceGates,
  });
  const now = yield* DateTime.now;
  const steering = yield* loadStorySteering({ organizationId, storyId, gates: readGates, now });
  const entries = [...Array.take(gathered, STORY_INTERACTIVE_EVIDENCE_LIMIT), ...view.anchors];
  const { audienceLabel, labels } = yield* loadPassLabels({
    organizationId,
    audience: facts.audience,
    gates: Array.getSomes(
      Array.map(
        [
          ...readGates,
          ...Array.map(entries, (entry) => entry.gate),
          ...Array.map(view.blocks, (block) => block.gate),
        ],
        Option.fromNullable,
      ),
    ),
    memberIds: Array.getSomes(
      Array.map(entries, ({ authorMemberId }) => Option.fromNullable(authorMemberId)),
    ),
  });

  const title: StoryTitleView = {
    ...view.title,
    lastHumanEditAt: Option.liftPredicate(
      DateTime.unsafeFromDate(facts.story.state?.lastEditedAt ?? facts.story.updatedAt),
      () => facts.story.titleSource === "person",
    ),
  };
  const ctx: StoryPassContext = {
    storyId,
    pass,
    covered,
    evidence: new Map(Array.map(entries, (entry) => [entry.key, entry] as const)),
    blocks: [
      titleBlockView({ title, owner: facts.story.titleSource === "person" ? "person" : "writer" }),
      ...view.blocks,
    ],
    title,
    status: {
      phase: facts.story.phase,
      phaseSource: facts.story.phaseSource,
      phaseChangedAt: DateTime.unsafeFromDate(facts.story.phaseChangedAt),
    },
    waitingOnCandidates: new Set(),
    sourcePhases: [],
    sourceTitles: [],
    deletedSentences: steering.deletedSentences,
    storyStartedAt: startedAt,
    storyCreatedAt: DateTime.unsafeFromDate(facts.story.createdAt),
    now,
    read,
    unsettledBlockIds: new Set(),
  };

  yield* Effect.annotateCurrentSpan({
    "stories.interactive.evidence": gathered.length,
    "stories.interactive.anchors": view.anchors.length,
  });

  return {
    ctx,
    labels,
    readerLabel: gate === null ? audienceLabel : gateLabel(labels, gate),
    renderedGuidance: renderGuidance(steering.guidance),
    renderedEdits: renderEdits(steering.edits),
  };
});

export type InteractiveContext = Effect.Effect.Success<ReturnType<typeof gatherInteractiveContext>>;
