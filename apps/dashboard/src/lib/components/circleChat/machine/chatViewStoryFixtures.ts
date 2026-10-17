// i18n-ignore-file: story fixtures standing in for a circle with machine moments in its chat
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { FakeStreamRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { Array, Option, pipe, Schema } from "effect";
import { COMPLETE } from "$lib/components/agents/storyZero";
import {
  STREAM_STORY_ROWS,
  STREAM_STORY_TEAM,
  streamViewFor,
} from "$lib/components/circleChat/chat/streamStoryFixtures";
import { messageEntry, messageSource } from "$lib/story/chatPlayground/chatRowFixtures";
import {
  agreedNudgeFixture,
  citedStreamEntry,
  LAST_VISIT_ENTRY,
  membershipRow,
  STORY_PERSON,
  storyCard,
} from "./machineStoryFixtures";

const CATCH_UP = [
  storyCard({
    id: "post-invite-spam",
    title: "Invite emails landing in spam",
    phase: "waiting",
    changedMinutes: 20,
    createdMinutes: 30,
    waitingOnViewer: true,
  }),
  storyCard({
    id: "post-team-price",
    title: "Team plan price: 12 or 15 a seat",
    phase: "agreed",
    changedMinutes: 40,
  }),
  storyCard({
    id: "post-hero-copy",
    title: "Landing hero copy for launch day",
    phase: "done",
    changedMinutes: 50,
  }),
  storyCard({
    id: "post-launch-slot",
    title: "Launch day slot and channel plan",
    phase: "discussing",
    changedMinutes: 55,
    createdMinutes: 60,
  }),
];

const NUDGES = [
  agreedNudgeFixture(
    storyCard({
      id: "post-team-price",
      title: "Team plan price: 12 or 15 a seat",
      phase: "agreed",
      changedMinutes: 40,
      agreed: {
        statement: "Team plan at 15 a seat, with a launch discount for the first 50 teams.",
        messageId: "launch.team-price-agreed",
      },
    }),
    "ok 15 it is, discount for the first 50 teams on the page",
  ),
  agreedNudgeFixture(
    storyCard({
      id: "post-demo-cut",
      title: "Demo video cut for the launch page",
      phase: "agreed",
      changedMinutes: 70,
      agreed: {
        statement: "Ship the 1:25 cut on the page; the long cut goes to YouTube.",
        messageId: "launch.demo-cut-agreed",
      },
    }),
    "1:25 cut on the page, long one on youtube, done",
  ),
];

const LAST_STREAM_AT = pipe(
  Array.last(STREAM_STORY_ROWS),
  Option.map(({ createdAt }) => createdAt),
  Option.getOrElse(() => 0),
);

const PROACTIVE_ENTRY: FakeStreamRow = messageEntry("e9999999999.reintersect-dkim", {
  ...messageSource({
    id: "reintersect-dkim",
    person: STORY_PERSON.reintersect,
    text: "Kai checked this on Monday: invites land in spam until the DKIM record is live.",
    createdAt: LAST_STREAM_AT + 60_000,
    postId: null,
    filing: "machine",
  }),
  proactive: {
    id: "proactive-dkim",
    kind: "answerable",
    citations: ["kai-dkim"],
    dismissedAt: null,
    feedback: null,
    relatedPostId: null,
  },
});

const ROWS = [...STREAM_STORY_ROWS, PROACTIVE_ENTRY];

const CIRCLE = {
  id: STREAM_STORY_TEAM.id,
  slug: STREAM_STORY_TEAM.slug,
  name: "Launch",
  emoji: "🚀",
  external: false,
  teamMembers: [],
};

const PageArgs = Schema.Struct({
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  limit: Schema.optional(Schema.Number),
  inclusive: Schema.optional(Schema.Boolean),
  start: Schema.optional(
    Schema.NullOr(Schema.Struct({ id: Schema.optional(Schema.NullOr(Schema.String)) })),
  ),
});

const decodePage = Schema.decodeUnknownOption(PageArgs);

const pageOf = (args: unknown) => {
  const options = Option.getOrUndefined(decodePage(args));
  const ordered = options?.dir === "backward" ? Array.reverse(ROWS) : ROWS;
  const startId = options?.start?.id ?? null;
  const index = startId === null ? -1 : ordered.findIndex((row) => row.id === startId);
  const from = index === -1 ? 0 : index + (options?.inclusive ? 0 : 1);

  return ordered.slice(from, from + (options?.limit ?? ordered.length));
};

const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

export const machineChatView = (hidden: ReadonlySet<string>) => {
  const stream = streamViewFor({ state: "populated", readThrough: null });

  return (queryName: string | undefined, args: unknown): StoryZeroView => {
    switch (queryName) {
      case "circleChat.membership":
        return view(membershipRow(LAST_VISIT_ENTRY));
      case "circleChat.catchUp":
        return view(CATCH_UP);
      case "circleChat.agreedNudges":
        return view(Array.filter(NUDGES, (row) => !hidden.has(row.id)));
      case "circleChat.stream":
        return view(pageOf(args));
      case "circleChat.streamEntry":
        return Option.match(citedStreamEntry(args), {
          onNone: () => stream(queryName, args),
          onSome: view,
        });
      case "circles.thisCircle":
        return view(CIRCLE);
      case "circles.myCircles":
        return view([]);
      default:
        return stream(queryName, args);
    }
  };
};
