import type { StoryCitationRef } from "@reintersect/effect/schema";
import type { StoryBriefStory } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { StoryCitationRefSchema, StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Duration, Effect, Option, Schema } from "effect";
import { audienceOf } from "#stories/assign/candidates";
import { loadMemberNames } from "#stories/write/labels";
import { loadWaitingPersonNames, storyWaitingOn } from "#stories/write/waitingPeople";
import { STORY_BRIEF_LOOKBACK, STORY_BRIEF_STORY_LOOKBACK } from "./contract.ts";
import { BRIEF_SOURCE_SELECT, briefSourceOf, CITABLE_SOURCE_KINDS } from "./sources.ts";

const STORY_BRIEF_ORG_STORY_LIMIT = 200;

const STORY_BRIEF_PHASE_CHANGES_PER_STORY = 3;

const STORY_BRIEF_SOURCES_PER_STORY = 6;

const STORY_BRIEF_SELECT = {
  id: true,
  title: true,
  phase: true,
  phaseChangedAt: true,
  waitingOnMemberIds: true,
  waitingOnPersonIds: true,
  waitingOnProbablePersonIds: true,
  waitingOnLabel: true,
  whereStands: true,
  whereStandsSources: true,
  lastActivityAt: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  doc: { select: { gates: { select: { gate: true } } } },
  phaseChanges: {
    orderBy: [{ at: "desc" }, { id: "asc" }],
    take: STORY_BRIEF_PHASE_CHANGES_PER_STORY,
    select: { phase: true, fromPhase: true, why: true, evidence: true, at: true },
  },
  sources: {
    where: { state: "active", kind: { in: [...CITABLE_SOURCE_KINDS] } },
    orderBy: [{ lastActivityAt: "desc" }, { id: "asc" }],
    take: STORY_BRIEF_SOURCES_PER_STORY,
    select: BRIEF_SOURCE_SELECT,
  },
} satisfies Prisma.StorySelect;

type StoryBriefRow = Prisma.StoryGetPayload<{ select: typeof STORY_BRIEF_SELECT }>;

const citationRefsOf = (value: unknown) =>
  Option.getOrElse(Schema.decodeUnknownOption(Schema.Array(StoryCitationRefSchema))(value), () =>
    Array.empty<StoryCitationRef>(),
  );

interface WaitingNames {
  readonly members: ReadonlyMap<string, string>;
  readonly people: ReadonlyMap<string, string>;
}

const waitingOnOf = (row: StoryBriefRow, names: WaitingNames) =>
  row.phase === "waiting"
    ? storyWaitingOn({
        memberIds: row.waitingOnMemberIds,
        people: {
          personIds: row.waitingOnPersonIds,
          probablePersonIds: row.waitingOnProbablePersonIds,
        },
        label: row.waitingOnLabel,
        memberNames: names.members,
        personNames: names.people,
      })
    : [];

interface StoryOfOptions {
  readonly row: StoryBriefRow;
  readonly names: WaitingNames;
  readonly since: Date;
}

const storyOf = ({ row, names, since }: StoryOfOptions) =>
  Option.map(
    audienceOf(row),
    (audience): StoryBriefStory => ({
      id: row.id,
      title: row.title.trim(),
      audience,
      phase: row.phase,
      phaseChangedAt: row.phaseChangedAt,
      waitingOn: waitingOnOf(row, names),
      whereStands: Option.map(
        Option.filter(Option.fromNullable(row.whereStands?.trim()), (text) => text !== ""),
        (text) => ({ text, refs: citationRefsOf(row.whereStandsSources) }),
      ),
      lastActivityAt: row.lastActivityAt,
      docGates: Array.filterMap(row.doc?.gates ?? [], ({ gate }) =>
        Schema.decodeUnknownOption(StoryGateSchema)(gate),
      ),
      sources: Array.filterMap(row.sources, briefSourceOf),
      phaseChanges: Array.filterMap(row.phaseChanges, (change) =>
        Option.liftPredicate(
          {
            from: Option.fromNullable(change.fromPhase),
            to: change.phase,
            at: change.at,
            why: Option.fromNullable(change.why),
            refs: citationRefsOf(change.evidence),
          },
          () => change.at >= since,
        ),
      ),
    }),
  );

export interface LoadBriefStoriesOptions {
  readonly organizationId: string;
  readonly nowMs: number;
}

export const loadBriefStories = Effect.fn("stories.brief.loadStories")(function* ({
  organizationId,
  nowMs,
}: LoadBriefStoriesOptions) {
  const db = yield* PrismaService;

  const since = new Date(nowMs - Duration.toMillis(STORY_BRIEF_LOOKBACK));
  const rows = yield* db.story.findMany({
    where: {
      organizationId,
      dismissedAt: null,
      mergedIntoStoryId: null,
      archivedAt: null,
      composeState: null,
      lastActivityAt: { gte: new Date(nowMs - Duration.toMillis(STORY_BRIEF_STORY_LOOKBACK)) },
    },
    orderBy: [{ lastActivityAt: "desc" }, { id: "asc" }],
    take: STORY_BRIEF_ORG_STORY_LIMIT,
    select: STORY_BRIEF_SELECT,
  });
  const members = yield* loadMemberNames({
    organizationId,
    memberIds: Array.flatMap(rows, ({ waitingOnMemberIds }) => waitingOnMemberIds),
  });
  const people = yield* loadWaitingPersonNames({
    organizationId,
    personIds: Array.flatMap(rows, ({ waitingOnPersonIds }) => waitingOnPersonIds),
  });

  return Array.filterMap(rows, (row) => storyOf({ row, names: { members, people }, since }));
});
