import type { Cause } from "effect";
import type {
  DerivedNarrowing,
  NarrowedSource,
  RegateDocSource,
  RegateRefGroup,
  RegateStorySourcesInput,
} from "./types.ts";
import { Array, Effect, HashSet, Match, Number, Option } from "effect";
import { refreshStoryPublicLinks } from "#publicLinks/storyRefresh";
import { refreshStoryActivityDays } from "#stories/activity/refresh";
import { StoryCollabClient } from "#stories/collab/client";
import { refreshStoryParticipants } from "#stories/participants";
import { StoryScheduling } from "#stories/scheduling";
import { requestStorySearchSyncQuietly } from "#stories/searchSync";
import { settleOutgrownStories } from "./audienceMove.ts";
import { citingBlocks } from "./citations.ts";
import { scopeStoryIds, storyCoverageGaps } from "./coverage.ts";
import { derivedBatchesOf, narrowDerivedCopies } from "./derived.ts";
import { regateStoryDoc } from "./doc.ts";
import { StoryRegateRejectedError, StoryRegateUnavailableError } from "./errors.ts";
import { looseMessageGroups } from "./loose.ts";
import { groupsOf, narrowedSources } from "./narrow.ts";
import { storyAudienceOutgrown } from "./outgrown.ts";
import { withEvidenceRefs } from "./refs.ts";
import { narrowSourceRows } from "./rows.ts";
import { sourcesOfScope } from "./sources.ts";
import { StoryDocRegate } from "./types.ts";
import { regateScopeUnits } from "./units.ts";

const STORY_REGATE_CONCURRENCY = 4;

const logRewriteSkipped = (storyId: string) =>
  Effect.logWarning("Couldn't request a story rewrite after narrowing its sources", { storyId });

const blockedKey = (storyId: string, gate: string) => `${storyId}\u0000${gate}`;

const docSummaryOf = (outcomes: ReadonlyArray<StoryDocRegate>) => {
  const rejected = Array.flatMap(outcomes, (outcome) =>
    StoryDocRegate.$match(outcome, {
      Written: ({ storyId, rejected: refused }) =>
        Array.map(refused, ({ sourceKey, gate }) => ({ storyId, sourceKey, gate })),
      Missing: () => [],
      Failed: () => [],
    }),
  );
  const failed = Array.filterMap(outcomes, (outcome) =>
    StoryDocRegate.$is("Failed")(outcome) ? Option.some(outcome.storyId) : Option.none(),
  );
  const purged = Array.filterMap(outcomes, (outcome) =>
    StoryDocRegate.$is("Written")(outcome) && outcome.purged
      ? Option.some(outcome.storyId)
      : Option.none(),
  );
  const blocked = HashSet.fromIterable(
    Array.map(rejected, ({ storyId, gate }) => blockedKey(storyId, gate)),
  );
  const failedStories = HashSet.fromIterable(failed);
  const settles = ({ storyId, gate }: NarrowedSource) =>
    !(HashSet.has(failedStories, storyId) || HashSet.has(blocked, blockedKey(storyId, gate)));
  const reactionsChanged = Number.sumAll(
    Array.map(outcomes, (outcome) =>
      StoryDocRegate.$is("Written")(outcome) ? outcome.reactionsChanged : 0,
    ),
  );

  return { rejected, failed, purged, settles, reactionsChanged };
};

export const runRegate = Effect.fn("stories.regate.run")(function* ({
  organizationId,
  scope,
  requestKey,
}: RegateStorySourcesInput) {
  const scheduling = yield* StoryScheduling;
  const collab = yield* StoryCollabClient;

  const sources = yield* sourcesOfScope({ organizationId, scope });
  const narrowed = yield* narrowedSources({ organizationId, sources });
  const loose = yield* Match.valueTags(scope, {
    circle: ({ teamId }) => looseMessageGroups({ organizationId, teamId }),
    agentChat: () => Effect.succeed(Array.empty<RegateRefGroup>()),
    story: () => Effect.succeed(Array.empty<RegateRefGroup>()),
  });
  const unitsMoved = yield* regateScopeUnits({ organizationId, scope });

  const groups = [...(yield* withEvidenceRefs(groupsOf(narrowed))), ...loose];
  const cited = yield* citingBlocks({ organizationId, groups });
  const inScope = yield* scopeStoryIds({ organizationId, scope });
  const storyIds = Array.dedupe([
    ...Array.map(narrowed, ({ storyId }) => storyId),
    ...Array.map(cited, ({ storyId }) => storyId),
    ...inScope,
  ]);
  const gaps = yield* storyCoverageGaps({ organizationId, storyIds });
  const reconcileOnly = Array.filter(
    Match.valueTags(scope, {
      circle: () => Array.empty<string>(),
      agentChat: () => Array.empty<string>(),
      story: ({ storyId }) => [storyId],
    }),
    (storyId) => !Array.some(gaps.stories, (story) => story.storyId === storyId),
  );
  const docTargets = [
    ...gaps.stories,
    ...Array.map(reconcileOnly, (storyId) => ({
      storyId,
      sources: Array.empty<RegateDocSource>(),
    })),
  ];

  yield* Effect.annotateCurrentSpan({
    "stories.regate.scope": scope._tag,
    "stories.regate.sources": sources.length,
    "stories.regate.narrowed": narrowed.length,
    "stories.regate.loose_groups": loose.length,
    "stories.regate.units_moved": unitsMoved,
    "stories.regate.audited_stories": storyIds.length,
  });

  const outcomes = yield* Effect.forEach(
    docTargets,
    (story) => regateStoryDoc({ organizationId, requestKey, ...story }),
    { concurrency: STORY_REGATE_CONCURRENCY },
  );
  const docs = docSummaryOf(outcomes);
  const settled = Array.filter(narrowed, docs.settles);

  const derived = yield* Effect.forEach(
    derivedBatchesOf([...groups, ...gaps.groups], [...cited, ...gaps.cited]),
    (batch) => narrowDerivedCopies({ organizationId, batch }),
  );
  const total = (pick: (each: DerivedNarrowing) => number) =>
    Number.sumAll(Array.map(derived, pick));

  yield* narrowSourceRows(settled);
  yield* Effect.forEach(
    Array.dedupe(Array.map(settled, ({ storyId }) => storyId)),
    (storyId) => refreshStoryActivityDays(storyId),
    { discard: true },
  );
  yield* refreshStoryParticipants({
    organizationId,
    storyIds: Array.map(settled, ({ storyId }) => storyId),
    sourceKeys: [],
  });

  const verdicts = yield* storyAudienceOutgrown({
    organizationId,
    storyIds,
    whereStandsCleared: Array.flatMap(derived, ({ whereStandsCleared }) => whereStandsCleared),
  });
  const audiences = yield* settleOutgrownStories({ organizationId, verdicts });
  const moved = HashSet.fromIterable(audiences.moved);
  const shared = Array.filterMap(outcomes, (outcome) =>
    StoryDocRegate.$is("Written")(outcome) && !HashSet.has(moved, outcome.storyId)
      ? Option.some(outcome.storyId)
      : Option.none(),
  );

  yield* Effect.forEach(
    shared,
    (storyId) =>
      refreshStoryPublicLinks({
        organizationId,
        storyId,
        readUngated: collab.read({ storyId, request: { gates: [] } }),
      }),
    { discard: true },
  );

  const rewrites = Array.filter(
    Array.dedupe([
      ...docs.purged,
      ...Array.flatMap(derived, ({ whereStandsCleared, waitingPeopleCleared }) => [
        ...whereStandsCleared,
        ...waitingPeopleCleared,
      ]),
    ]),
    (storyId) => !(HashSet.has(moved, storyId) || Array.contains(audiences.rewritten, storyId)),
  );

  yield* Effect.forEach(
    rewrites,
    (storyId) =>
      scheduling.markStoryDirty({ storyId, urgency: "normal" }).pipe(
        Effect.catchTags({
          RedisError: () => logRewriteSkipped(storyId),
          AddJobError: () => logRewriteSkipped(storyId),
          GetQueueError: () => logRewriteSkipped(storyId),
        }),
      ),
    { discard: true },
  );
  yield* requestStorySearchSyncQuietly(storyIds);
  yield* Effect.annotateCurrentSpan({
    "stories.regate.stories": outcomes.length,
    "stories.regate.missing": Array.filter(outcomes, StoryDocRegate.$is("Missing")).length,
    "stories.regate.failed": docs.failed.length,
    "stories.regate.rejected": docs.rejected.length,
    "stories.regate.purged_stories": docs.purged.length,
    "stories.regate.reactions_changed": docs.reactionsChanged,
    "stories.regate.rows_settled": settled.length,
    "stories.regate.rewrites": rewrites.length,
    "stories.regate.audience_moved": audiences.moved.length,
    "stories.regate.audience_rewrites": audiences.rewritten.length,
    "stories.regate.revisions_narrowed": total(({ revisionsNarrowed }) => revisionsNarrowed),
    "stories.regate.revisions_cleared": total(({ revisionsCleared }) => revisionsCleared),
    "stories.regate.phase_whys_cleared": total(({ phaseWhysCleared }) => phaseWhysCleared),
    "stories.regate.briefs_trimmed": total(({ briefsTrimmed }) => briefsTrimmed),
    "stories.regate.memory_facts_retracted": total((each) => each.memoryFactsRetracted),
    "stories.regate.memories_retired": total(({ memoriesRetired }) => memoriesRetired),
    "stories.regate.steers_narrowed": total(({ steersNarrowed }) => steersNarrowed),
    "stories.regate.guidance_narrowed": total(({ guidanceNarrowed }) => guidanceNarrowed),
    "stories.regate.guidance_retired": total(({ guidanceRetired }) => guidanceRetired),
  });

  if (Array.isNonEmptyReadonlyArray(docs.rejected)) {
    return yield* new StoryRegateRejectedError({
      storyIds: Array.dedupe(Array.map(docs.rejected, ({ storyId }) => storyId)),
      sourceKeys: Array.dedupe(Array.map(docs.rejected, ({ sourceKey }) => sourceKey)),
    });
  }

  if (Array.isNonEmptyReadonlyArray(docs.failed)) {
    return yield* new StoryRegateUnavailableError({ storyIds: Array.dedupe(docs.failed) });
  }
});

export const logRegateFailure = (
  { organizationId, scope }: RegateStorySourcesInput,
  cause: Cause.Cause<unknown>,
) =>
  Effect.logError("Couldn't narrow story text after a source became more private", {
    organizationId,
    scope: scope._tag,
    cause,
  });
