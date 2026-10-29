import type { CandidateStory } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  ParsedStoryGate,
  pairStoryGate,
  parseStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Match, Option } from "effect";
import { readersOfGates } from "#stories/access/readers";
import { centroidOf, roomGateOf, storyStanding } from "./rows.ts";

const CANDIDATE_SELECT = {
  id: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  dismissedAt: true,
  mergedIntoStoryId: true,
  archivedAt: true,
  sources: {
    where: { state: { in: ["active", "removed"] } },
    select: { sourceKey: true, state: true },
  },
  themeProfile: { select: { centroid: true } },
} satisfies Prisma.StorySelect;

type CandidateRow = Prisma.StoryGetPayload<{ select: typeof CANDIDATE_SELECT }>;

export interface LoadCandidateStoriesOptions {
  readonly organizationId: string;
  readonly roomKey: string;
}

const gated = (gate: StoryGate): StoryAudience => StoryAudience.Gated({ gate });

type StoryAudienceRow = Pick<
  CandidateRow,
  | "audienceKind"
  | "audienceTeamId"
  | "audiencePairAId"
  | "audiencePairBId"
  | "audienceAgentConversationId"
  | "audienceMemberId"
>;

export const audienceOf = (row: StoryAudienceRow) =>
  Match.value(row.audienceKind).pipe(
    Match.when("workspace", () => Option.some<StoryAudience>(StoryAudience.Workspace())),
    Match.when("circle", () =>
      Option.map(Option.fromNullable(row.audienceTeamId), (teamId) =>
        gated(circleStoryGate(teamId)),
      ),
    ),
    Match.when("pair", () =>
      Option.map(
        Option.all([
          Option.fromNullable(row.audiencePairAId),
          Option.fromNullable(row.audiencePairBId),
        ]),
        ([memberAId, memberBId]) => gated(pairStoryGate(memberAId, memberBId)),
      ),
    ),
    Match.when("agentChat", () =>
      Option.map(Option.fromNullable(row.audienceAgentConversationId), (agentConversationId) =>
        gated(agentChatStoryGate(agentConversationId)),
      ),
    ),
    Match.when("member", () =>
      Option.map(Option.fromNullable(row.audienceMemberId), (memberId) =>
        gated(memberStoryGate(memberId)),
      ),
    ),
    Match.exhaustive,
  );

const containerWhere = (gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: ({ teamId }): Prisma.StoryWhereInput => ({
      audienceKind: "circle",
      audienceTeamId: teamId,
    }),
    Pair: ({ memberAId, memberBId }): Prisma.StoryWhereInput => ({
      audienceKind: "pair",
      audiencePairAId: memberAId,
      audiencePairBId: memberBId,
    }),
    AgentChat: ({ agentConversationId }): Prisma.StoryWhereInput => ({
      audienceKind: "agentChat",
      audienceAgentConversationId: agentConversationId,
    }),
    Member: ({ memberId }): Prisma.StoryWhereInput => ({
      audienceKind: "member",
      audienceMemberId: memberId,
    }),
  });

const circlesHolding = (readers: HashSet.HashSet<string>) =>
  Option.map(
    Option.liftPredicate(Array.fromIterable(readers), Array.isNonEmptyReadonlyArray),
    (memberIds): Prisma.StoryWhereInput => ({
      audienceKind: "circle",
      audienceTeam: {
        AND: Array.map(memberIds, (memberId) => ({
          teamMembers: { some: { memberId, disabled: false } },
        })),
      },
    }),
  );

const readsThroughCircles = (gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: () => false,
    Pair: () => true,
    AgentChat: () => true,
    Member: () => false,
  });

export const loadCandidateStories = Effect.fn("stories.assign.candidates")(function* ({
  organizationId,
  roomKey,
}: LoadCandidateStoriesOptions) {
  const db = yield* PrismaService;

  const room = yield* roomGateOf(roomKey);
  const personal = Option.filter(room, readsThroughCircles);
  const readers = yield* Option.match(personal, {
    onNone: () => Effect.succeed(HashSet.empty<string>()),
    onSome: (gate) =>
      Effect.map(readersOfGates({ organizationId, gates: [gate] }), (byGate) =>
        Option.getOrElse(HashMap.get(byGate, gate), () => HashSet.empty<string>()),
      ),
  });

  const rows = yield* db.story.findMany({
    where: {
      organizationId,
      mergedIntoStoryId: null,
      archivedAt: null,
      OR: [
        { audienceKind: "workspace" },
        ...Option.toArray(Option.map(room, containerWhere)),
        ...Option.toArray(Option.flatMap(personal, () => circlesHolding(readers))),
      ],
    },
    select: CANDIDATE_SELECT,
  });

  yield* Effect.annotateCurrentSpan({
    "stories.assign.room": roomKey,
    "stories.assign.candidates": rows.length,
  });

  return Array.filterMap(rows, (row) =>
    Option.map(audienceOf(row), (audience) => {
      const [active, removed] = Array.partition(row.sources, ({ state }) => state === "removed");

      return {
        storyId: row.id,
        state: storyStanding(row),
        audience,
        activeUnitKeys: HashSet.fromIterable(Array.map(active, ({ sourceKey }) => sourceKey)),
        removedUnitKeys: HashSet.fromIterable(Array.map(removed, ({ sourceKey }) => sourceKey)),
        centroid: centroidOf(row.themeProfile),
      } satisfies CandidateStory;
    }),
  );
});
