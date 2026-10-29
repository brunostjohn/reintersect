import type { StoryPhaseRow } from "#home/briefStories";
import type { BriefEvent } from "#home/types";
import {
  ConversationPhaseSchema,
  HomeBriefEventSchema,
  StoryPhaseSchema,
} from "@reintersect/effect/schema";
import { Array, Order, Record, Schema } from "effect";
import { latestStoryChanges, storyPhaseEventOf } from "#home/briefStories";

const STRICT = { parseOptions: { onExcessProperty: "error" as const } };

const StoryIdSchema = Schema.String.pipe(Schema.pattern(/^story-[a-z0-9-]+$/));

const MemberIdSchema = Schema.String.pipe(Schema.pattern(/^member-[a-z0-9-]+$/));

const PersonIdSchema = Schema.String.pipe(Schema.pattern(/^person-[a-z0-9-]+$/));

const StoryChangeFixtureSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.pattern(/^change-[a-z0-9-]+$/)),
  phase: StoryPhaseSchema,
  fromPhase: Schema.optionalWith(Schema.NullOr(StoryPhaseSchema), { default: () => null }),
  at: Schema.Date,
  why: Schema.optionalWith(Schema.NullOr(Schema.NonEmptyTrimmedString), { default: () => null }),
  setBy: Schema.optional(MemberIdSchema),
}).annotations(STRICT);

const StoryFixtureSchema = Schema.Struct({
  id: StoryIdSchema,
  title: Schema.String,
  whereStands: Schema.optionalWith(Schema.NullOr(Schema.NonEmptyTrimmedString), {
    default: () => null,
  }),
  circle: Schema.optionalWith(
    Schema.NullOr(Schema.Struct({ id: Schema.String, name: Schema.String }).annotations(STRICT)),
    { default: () => null },
  ),
  participants: Schema.optionalWith(Schema.Array(MemberIdSchema), { default: () => [] }),
  waitingOnMembers: Schema.optionalWith(Schema.Array(MemberIdSchema), { default: () => [] }),
  waitingOnPeople: Schema.optionalWith(Schema.Array(PersonIdSchema), { default: () => [] }),
  probablePeople: Schema.optionalWith(Schema.Array(PersonIdSchema), { default: () => [] }),
  changes: Schema.NonEmptyArray(StoryChangeFixtureSchema),
}).annotations(STRICT);

export type HomeBriefEvalStory = typeof StoryFixtureSchema.Type;

const ContextFixtureSchema = Schema.Struct({
  postId: Schema.String,
  state: Schema.NullOr(
    Schema.Struct({
      phase: ConversationPhaseSchema,
      whereStands: Schema.NullOr(Schema.String),
      agreedStatement: Schema.NullOr(Schema.String),
    }).annotations(STRICT),
  ),
  decision: Schema.NullOr(
    Schema.Struct({
      title: Schema.String,
      summary: Schema.String,
      recordedAt: Schema.String,
    }).annotations(STRICT),
  ),
  messages: Schema.Array(
    Schema.Struct({ author: Schema.String, text: Schema.String, at: Schema.String }).annotations(
      STRICT,
    ),
  ),
}).annotations(STRICT);

export const HomeBriefEvalFixtureSchema = Schema.Struct({
  description: Schema.NonEmptyTrimmedString,
  people: Schema.optionalWith(Schema.Record({ key: MemberIdSchema, value: Schema.String }), {
    default: () => ({}),
  }),
  outsidePeople: Schema.optionalWith(
    Schema.Record({ key: PersonIdSchema, value: Schema.NonEmptyTrimmedString }),
    { default: () => ({}) },
  ),
  events: Schema.Array(HomeBriefEventSchema),
  contexts: Schema.optionalWith(Schema.Array(ContextFixtureSchema), { default: () => [] }),
  stories: Schema.Array(StoryFixtureSchema),
  expected: Schema.Struct({
    cited: Schema.Array(StoryIdSchema),
    absent: Schema.Array(StoryIdSchema),
  }).annotations(STRICT),
}).annotations(STRICT);

export type HomeBriefEvalFixture = typeof HomeBriefEvalFixtureSchema.Type;

const byNewestChange = Order.combine(
  Order.reverse(
    Order.mapInput(Order.number, ({ at }: HomeBriefEvalStory["changes"][number]) => at.getTime()),
  ),
  Order.reverse(
    Order.mapInput(Order.string, ({ id }: HomeBriefEvalStory["changes"][number]) => id),
  ),
);

const storyRow = (story: HomeBriefEvalStory) => {
  const changes = Array.sort(story.changes, byNewestChange);

  return {
    id: story.id,
    title: story.title,
    phase: Array.headNonEmpty(changes).phase,
    waitingOnMemberIds: [...story.waitingOnMembers],
    waitingOnPersonIds: [...story.waitingOnPeople],
    waitingOnProbablePersonIds: [...story.probablePeople],
    waitingOnLabel: null,
    whereStands: story.whereStands,
    participantMemberIds: [...story.participants],
    audienceTeam: story.circle === null ? null : { ...story.circle },
    phaseChanges: Array.map(changes, ({ id, phase, fromPhase, at, why, setBy }) => ({
      id,
      phase,
      fromPhase,
      source: setBy === undefined ? ("machine" as const) : ("person" as const),
      memberId: setBy ?? null,
      why,
      at,
    })),
  } satisfies StoryPhaseRow;
};

const TAG_RANK: Readonly<Record<BriefEvent["_tag"], number>> = {
  agentRun: 0,
  decided: 1,
  agreed: 1,
  moved: 1,
  story: 2,
  recap: 3,
};

const byProductionOrder = Order.mapInput(Order.number, ({ _tag }: BriefEvent) => TAG_RANK[_tag]);

export const fixtureBriefEvents = (fixture: HomeBriefEvalFixture) => {
  const members = new Map(Record.toEntries(fixture.people));
  const people = new Map(Record.toEntries(fixture.outsidePeople));
  const stories = Array.map(latestStoryChanges(Array.map(fixture.stories, storyRow)), (latest) =>
    storyPhaseEventOf(latest, { actors: members, members, people }),
  );

  return Array.sort([...fixture.events, ...stories], byProductionOrder);
};
