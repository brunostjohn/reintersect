import type { HomeBriefEvent } from "@reintersect/effect/schema";
import type { BriefEvent, HomeBriefReader, HomeBriefStoryEvent } from "#home/types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { HOME_BRIEF_PARTICIPANTS_MAX, homeBriefCitationOf } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option, Order, pipe, String } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { readableStoriesWhere } from "#ai/tools/stories/access";
import { boundedText } from "#home/briefContext";
import { loadMemberNames } from "#stories/write/labels";
import { loadWaitingPersonNames, storyWaitingOn } from "#stories/write/waitingPeople";

export const BRIEF_STORY_SCAN = 40;

export const BRIEF_STORY_CHANGES_LIMIT = 4;

export const isHomeBriefEvent = (event: BriefEvent): event is HomeBriefEvent =>
  event._tag !== "story";

export const briefCitationOf = (event: BriefEvent) =>
  isHomeBriefEvent(event)
    ? homeBriefCitationOf(event)
    : { kind: "story" as const, id: event.storyId, messageId: null, circleId: event.circleId };

const STORY_SELECT = {
  id: true,
  title: true,
  phase: true,
  waitingOnMemberIds: true,
  waitingOnPersonIds: true,
  waitingOnProbablePersonIds: true,
  waitingOnLabel: true,
  whereStands: true,
  participantMemberIds: true,
  audienceTeam: { select: { id: true, name: true } },
} satisfies Prisma.StorySelect;

const PHASE_CHANGE_SELECT = {
  id: true,
  phase: true,
  fromPhase: true,
  source: true,
  memberId: true,
  why: true,
  at: true,
} satisfies Prisma.StoryPhaseChangeSelect;

export type StoryPhaseRow = Prisma.StoryGetPayload<{
  select: typeof STORY_SELECT & { phaseChanges: { select: typeof PHASE_CHANGE_SELECT } };
}>;

interface ActorNamesOptions {
  readonly organizationId: string;
  readonly memberIds: ReadonlyArray<string>;
}

const loadActorNames = Effect.fn("home.brief.storyActorNames")(function* ({
  organizationId,
  memberIds,
}: ActorNamesOptions) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(memberIds)) return new Map<string, string>();

  const members = yield* db.member.findMany({
    where: { id: { in: [...memberIds] }, organizationId },
    select: { id: true, user: { select: { firstName: true } } },
  });

  return new Map(
    Array.filterMap(members, ({ id, user }) =>
      pipe(
        Option.fromNullable(user.firstName),
        Option.map(String.trim),
        Option.filter(String.isNonEmpty),
        Option.map((name) => [id, name] as const),
      ),
    ),
  );
});

interface PhaseChangeActor {
  readonly source: string;
  readonly memberId: string | null;
}

const setBy = ({ source, memberId }: PhaseChangeActor) =>
  Option.filter(Option.fromNullable(memberId), () => source === "person");

interface TimedChange {
  readonly change: { readonly at: Date };
}

const byNewestChange = Order.reverse(
  Order.mapInput(Order.number, ({ change }: TimedChange) => change.at.getTime()),
);

export const latestStoryChanges = (rows: ReadonlyArray<StoryPhaseRow>) =>
  pipe(
    rows,
    Array.filterMap((story) =>
      Option.map(Array.head(story.phaseChanges), (change) => ({ story, change })),
    ),
    Array.filter(({ change }) => change.phase !== "quiet"),
    Array.sort(byNewestChange),
    Array.take(BRIEF_STORY_CHANGES_LIMIT),
  );

export type LatestStoryChange = ReturnType<typeof latestStoryChanges>[number];

const stillWaiting = ({ story, change }: LatestStoryChange) =>
  change.phase === "waiting" && story.phase === "waiting";

interface StoryEventNames {
  readonly actors: ReadonlyMap<string, string>;
  readonly members: ReadonlyMap<string, string>;
  readonly people: ReadonlyMap<string, string>;
}

export const storyPhaseEventOf = (
  { story, change }: LatestStoryChange,
  names: StoryEventNames,
): HomeBriefStoryEvent => {
  const actor = setBy(change);

  return {
    _tag: "story",
    id: change.id,
    storyId: story.id,
    title: Option.getOrNull(Option.liftPredicate(String.trim(story.title), String.isNonEmpty)),
    circleId: story.audienceTeam?.id ?? null,
    circleName: story.audienceTeam?.name ?? null,
    at: change.at.getTime(),
    phase: change.phase,
    fromPhase: change.fromPhase,
    why: boundedText(change.why),
    actorName: Option.getOrNull(
      Option.flatMap(actor, (memberId) => Option.fromNullable(names.actors.get(memberId))),
    ),
    waitingOn: stillWaiting({ story, change })
      ? storyWaitingOn({
          memberIds: story.waitingOnMemberIds,
          people: {
            personIds: story.waitingOnPersonIds,
            probablePersonIds: story.waitingOnProbablePersonIds,
          },
          label: story.waitingOnLabel,
          memberNames: names.members,
          personNames: names.people,
        })
      : [],
    whereStands: boundedText(story.whereStands),
    participantIds: pipe(
      [...Option.toArray(actor), ...story.participantMemberIds],
      Array.dedupe,
      Array.take(HOME_BRIEF_PARTICIPANTS_MAX),
    ),
    messageCount: 0,
    messageIds: [],
    agentKind: null,
  };
};

export interface StoryPhaseEventsOptions {
  readonly reader: HomeBriefReader;
  readonly startedAt: Date;
  readonly endedAt: Date;
}

export const loadStoryPhaseEvents = Effect.fn("home.brief.storyPhaseEvents")(
  function* ({ reader, startedAt, endedAt }: StoryPhaseEventsOptions) {
    const db = yield* PrismaService;

    const inWindow = { at: { gte: startedAt, lte: endedAt } };
    const readable = yield* readableStoriesWhere;
    const stories = yield* db.story.findMany({
      where: { AND: [readable, { phaseChanges: { some: inWindow } }] },
      orderBy: [{ phaseChangedAt: "desc" }, { id: "desc" }],
      take: BRIEF_STORY_SCAN,
      select: {
        ...STORY_SELECT,
        phaseChanges: {
          where: inWindow,
          orderBy: [{ at: "desc" }, { id: "desc" }],
          take: 1,
          select: PHASE_CHANGE_SELECT,
        },
      },
    });
    const latest = latestStoryChanges(stories);
    const waiting = Array.filter(latest, stillWaiting);
    const actors = yield* loadActorNames({
      organizationId: reader.orgId,
      memberIds: Array.dedupe(Array.filterMap(latest, ({ change }) => setBy(change))),
    });
    const members = yield* loadMemberNames({
      organizationId: reader.orgId,
      memberIds: Array.flatMap(waiting, ({ story }) => story.waitingOnMemberIds),
    });
    const people = yield* loadWaitingPersonNames({
      organizationId: reader.orgId,
      personIds: Array.flatMap(waiting, ({ story }) => story.waitingOnPersonIds),
    });

    yield* Effect.annotateCurrentSpan({
      "home_brief.story_candidates": stories.length,
      "home_brief.story_count": latest.length,
      "home_brief.story_waiting_count": waiting.length,
    });

    return Array.map(latest, (latestChange) =>
      storyPhaseEventOf(latestChange, { actors, members, people }),
    );
  },
  (effect, { reader }) =>
    effect.pipe(
      Effect.provideService(ToolAudience, Audience.Caller()),
      Effect.provideService(CurrentUser, reader),
    ),
);
