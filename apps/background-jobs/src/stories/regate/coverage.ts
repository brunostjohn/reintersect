import type { Prisma } from "@reintersect/database";
import type {
  CitingBlock,
  CoverageStory,
  RefGate,
  RegateDocSource,
  RegateRefGroup,
  ScopeStoriesOptions,
  StoryCoverageGaps,
  StoryCoverageGapsOptions,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Match, Option, Record, Schema } from "effect";
import { StoryEvidenceRefSchema } from "#stories/jobs/contract";
import { normalizeEvidenceRefs } from "#stories/purge/refs";
import { coveredStories, storyTargetKey } from "./audience.ts";
import { inRefChunks } from "./chunks.ts";
import { currentRefGates, evidenceRefKey } from "./refGates.ts";

const NO_GAPS: StoryCoverageGaps = { stories: [], groups: [], cited: [] };

const LIVE_SOURCE = { state: { not: "gone" } } satisfies Prisma.StorySourceWhereInput;

const gateKeyOf = ({ gate, target }: RefGate) => `${gate}\u0000${target}`;

export const coverageSourceKey = ({ gate, target }: RefGate) => `coverage:${gate}:${target}`;

const scopeStoryWhere = (scope: ScopeStoriesOptions["scope"]) =>
  Match.valueTags(scope, {
    circle: ({ teamId }): Prisma.StoryWhereInput => ({
      OR: [
        { audienceTeamId: teamId },
        { sources: { some: { ...LIVE_SOURCE, gateTeamId: teamId } } },
      ],
    }),
    agentChat: ({ agentConversationId }): Prisma.StoryWhereInput => ({
      OR: [
        { audienceAgentConversationId: agentConversationId },
        {
          sources: {
            some: {
              ...LIVE_SOURCE,
              OR: [{ agentConversationId }, { gateAgentConversationId: agentConversationId }],
            },
          },
        },
      ],
    }),
    story: ({ storyId }): Prisma.StoryWhereInput => ({ id: storyId }),
  });

export const scopeStoryIds = Effect.fn("stories.regate.scopeStories")(function* ({
  organizationId,
  scope,
}: ScopeStoriesOptions) {
  const db = yield* PrismaService;

  const stories = yield* db.story.findMany({
    where: {
      AND: [{ organizationId, doc: { is: { absorbedIntoStoryId: null } } }, scopeStoryWhere(scope)],
    },
    select: { id: true },
  });

  return Array.map(stories, ({ id }) => id);
});

interface GappedCitation extends RefGate {
  readonly storyId: string;
  readonly blockId: string;
  readonly ref: CitingBlock["ref"];
}

const docSourcesOf = (gaps: ReadonlyArray<GappedCitation>) =>
  Array.map(
    Record.values(Array.groupBy(gaps, gateKeyOf)),
    (same): RegateDocSource => ({
      sourceKey: coverageSourceKey(Array.headNonEmpty(same)),
      gate: Array.headNonEmpty(same).gate,
      target: Array.headNonEmpty(same).target,
      blockIds: Array.dedupe(Array.map(same, ({ blockId }) => blockId)),
      citations: Array.map(same, ({ blockId, ref }) => ({ blockId, ref })),
    }),
  );

export const storyCoverageGaps = Effect.fn("stories.regate.coverageGaps")(function* ({
  organizationId,
  storyIds,
}: StoryCoverageGapsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return NO_GAPS;

  const rows = yield* inRefChunks(storyIds, (ids) =>
    db.storyCitation.findMany({
      where: {
        organizationId,
        storyId: { in: [...ids] },
        doc: { is: { absorbedIntoStoryId: null } },
      },
      orderBy: [{ storyId: "asc" }, { blockId: "asc" }, { refKind: "asc" }, { refId: "asc" }],
      select: { storyId: true, blockId: true, refKind: true, refId: true },
    }),
  );
  const citations = Array.filterMap(rows, ({ storyId, blockId, refKind, refId }) =>
    Option.map(
      Schema.decodeUnknownOption(StoryEvidenceRefSchema)({ kind: refKind, id: refId }),
      (ref) => ({ storyId, blockId, ref }),
    ),
  );
  const gates = yield* currentRefGates({
    organizationId,
    refs: normalizeEvidenceRefs(Array.map(citations, ({ ref }) => ref)),
  });
  const gated = Array.filterMap(citations, (citation) =>
    Option.map(
      HashMap.get(gates, evidenceRefKey(citation.ref)),
      (refGate): GappedCitation => ({ ...citation, ...refGate }),
    ),
  );
  const covered = yield* coveredStories({
    organizationId,
    storyIds: Array.dedupe(Array.map(gated, ({ storyId }) => storyId)),
    targets: Array.dedupe(Array.map(gated, ({ target }) => target)),
  });

  const gaps = Array.filter(
    gated,
    ({ storyId, target }) => !HashSet.has(covered, storyTargetKey(storyId, target)),
  );
  const stories = Array.filterMap(
    Record.toEntries(Array.groupBy(gaps, ({ storyId }) => storyId)),
    ([storyId, storyGaps]) =>
      Option.map(
        Option.liftPredicate(docSourcesOf(storyGaps), Array.isNonEmptyArray),
        (sources): CoverageStory => ({ storyId, sources }),
      ),
  );
  const groups = Array.map(
    Record.values(Array.groupBy(gaps, gateKeyOf)),
    (same): RegateRefGroup => ({
      sourceKey: coverageSourceKey(Array.headNonEmpty(same)),
      gate: Array.headNonEmpty(same).gate,
      target: Array.headNonEmpty(same).target,
      refs: normalizeEvidenceRefs(Array.map(same, ({ ref }) => ref)),
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.regate.coverage_stories": storyIds.length,
    "stories.regate.coverage_citations": citations.length,
    "stories.regate.coverage_gaps": gaps.length,
  });

  return {
    stories,
    groups,
    cited: Array.map(
      gaps,
      ({ storyId, blockId, ref, gate, target }): CitingBlock => ({
        storyId,
        blockId,
        sourceKey: coverageSourceKey({ gate, target }),
        ref,
      }),
    ),
  } satisfies StoryCoverageGaps;
});
