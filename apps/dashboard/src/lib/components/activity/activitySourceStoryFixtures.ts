// i18n-ignore-file: storybook fixtures for the "Where this came from" sections in Activity

import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { Array, Predicate } from "effect";
import { callFixture } from "$lib/components/calls/block/callFixtures";
import { STORY_NOW } from "$lib/components/circleChat/pane/paneStorySpecs";
import {
  circleRow,
  page,
  STORY_STREAM,
  view,
} from "$lib/components/circleChat/pane/paneStoryViews";
import {
  DM_STORY_PARTNER,
  DM_STORY_VIEWER,
  dmStoryMessage,
} from "$lib/components/dms/dmStoryFixtures";

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const LONG =
  "Here's where the launch stands: the pricing page copy still needs the enterprise tier, the invite email went out to the first two hundred, and the demo cut is down to a minute twenty. I'll keep a running list in the doc so nobody has to ask twice.";

const thread = (id: string, lines: ReadonlyArray<string>, startedAt: number) =>
  Array.map(lines, (text, index) =>
    dmStoryMessage({
      id: index === 2 ? id : `${id}-${index}`,
      from: index % 2 === 0 ? DM_STORY_PARTNER : DM_STORY_VIEWER,
      at: startedAt + index * 2 * MINUTE,
      text,
    }),
  );

const PRICING = thread(
  "dm-pricing-copy",
  [
    "Can you take the pricing page copy? Marketing wants it before the review.",
    "Sure, what's the deadline?",
    "I'll send you the pricing page copy before the launch review.",
    "Perfect, thank you!",
    "I'll flag the enterprise tier wording too.",
  ],
  STORY_NOW - 26 * HOUR,
);

const DESIGN = thread(
  "dm-design-crit",
  [LONG, LONG, `I'll book the big room for Thursday's design crit. ${LONG}`, LONG, LONG],
  STORY_NOW - 30 * HOUR,
);

const POOL = [
  dmStoryMessage({
    id: "dm-pool-1",
    from: DM_STORY_PARTNER,
    at: STORY_NOW - 3 * HOUR,
    text: "The digest workers keep exhausting the pool around 9am.",
  }),
  dmStoryMessage({
    id: "dm-pool-2",
    from: DM_STORY_VIEWER,
    at: STORY_NOW - 3 * HOUR + MINUTE,
    text: "Could we size it per worker instead of per host?",
  }),
  dmStoryMessage({
    id: "dm-pool-3",
    from: DM_STORY_PARTNER,
    at: STORY_NOW - 3 * HOUR + 2 * MINUTE,
    text: "Let's take it to Backend so Theo sees it.",
  }),
];

export const DM_CALL_ID = "call-dm-importer";

export const CHAT_CALL_ID = "call-chat-standup";

const CALL_DM = [
  dmStoryMessage({
    id: "dm-call-ask",
    from: DM_STORY_PARTNER,
    at: STORY_NOW - 5 * HOUR,
    text: "Got ten minutes to talk through the importer cut?",
  }),
  dmStoryMessage({
    id: "dm-call-yes",
    from: DM_STORY_VIEWER,
    at: STORY_NOW - 5 * HOUR + MINUTE,
    text: "Yes, calling you now.",
  }),
  dmStoryMessage({
    id: "dm-call-importer",
    from: DM_STORY_VIEWER,
    at: STORY_NOW - 5 * HOUR + 2 * MINUTE,
    call: { callId: DM_CALL_ID, phase: "started", state: null },
  }),
  dmStoryMessage({
    id: "dm-call-after",
    from: DM_STORY_PARTNER,
    at: STORY_NOW - 4 * HOUR,
    text: "Thanks, that settled it. I'll write it up for Backend.",
  }),
];

const MESSAGES = [...PRICING, ...DESIGN, ...POOL, ...CALL_DM];

const CHAT_CALL_AT = 8;

const CHAT_CALL_ENTRY = {
  id: `${STORY_STREAM[CHAT_CALL_AT - 1]?.id ?? ""}-call`,
  teamId: circleRow.id,
  kind: "call",
  messageId: null,
  postId: null,
  callId: CHAT_CALL_ID,
  createdAt: STORY_NOW - 2 * HOUR,
  message: undefined,
  post: undefined,
  call: callFixture({
    id: CHAT_CALL_ID,
    teamId: circleRow.id,
    postId: "post-standup",
    status: "scheduled",
    title: "Importer standup",
    startedAt: null,
    presentCount: 0,
    scheduledFor: STORY_NOW + 3 * HOUR,
  }),
};

const chatStreamView = (args: unknown): StoryZeroView | undefined => {
  const start = argOf(args, "start");

  if (!Predicate.isRecord(start) || start.id !== CHAT_CALL_ENTRY.id) return undefined;

  return view(
    argOf(args, "dir") === "backward"
      ? Array.reverse(STORY_STREAM.slice(0, CHAT_CALL_AT)).slice(0, Number(argOf(args, "limit")))
      : STORY_STREAM.slice(CHAT_CALL_AT, CHAT_CALL_AT + Number(argOf(args, "limit"))),
  );
};

const argOf = (args: unknown, key: string) => (Predicate.isRecord(args) ? args[key] : undefined);

const threadOf = (args: unknown) => {
  const start = argOf(args, "start");
  const startId = Predicate.isRecord(start) && typeof start.id === "string" ? start.id : null;

  return (
    [PRICING, DESIGN, POOL, CALL_DM].find((messages) =>
      messages.some(({ id }) => id === startId),
    ) ?? []
  );
};

const card = (id: string, titleText: string, phase: string, hoursAgo: number) => ({
  id,
  teamId: circleRow.id,
  titleText,
  titleSource: "human",
  phase,
  lastMessageAt: STORY_NOW - hoursAgo * HOUR,
});

const CARDS = [
  card("post-rate-limits", "Public API rate limits for Bramble's sync", "waiting", 1),
  card("post-sdk", "SDK 0.9 release and changelog", "discussing", 3),
  card("post-migration", "Deploys stuck behind the migration lock", "doing", 5),
  card("post-pricing", "Launch the pricing page on Thursday", "decided", 8),
  card("post-postgres", "Too many Postgres connections at 9am", "decided", 20),
];

const conversationsView = (args: unknown): StoryZeroView => {
  if (argOf(args, "teamId") !== circleRow.id) return view([]);

  const phases = argOf(args, "phases");
  const shown = Array.isArray(phases) ? CARDS.filter(({ phase }) => phases.includes(phase)) : CARDS;

  return view(shown.slice(0, Number(argOf(args, "limit") ?? shown.length)));
};

export const SOURCE_VIEWS: Readonly<Record<string, (args: unknown) => StoryZeroView | undefined>> =
  {
    "people.oneSingularMessage": (args) =>
      view(MESSAGES.find(({ id }) => id === argOf(args, "id"))),
    "people.messagesPaginated": (args) => view(page(threadOf(args), args)),
    "people.messagesByIds": (args) => {
      const ids = argOf(args, "messageIds");

      return view(Array.isArray(ids) ? MESSAGES.filter(({ id }) => ids.includes(id)) : []);
    },
    "people.callMessage": (args) =>
      view(MESSAGES.find(({ callId }) => callId !== null && callId === argOf(args, "callId"))),
    "circleChat.conversations": conversationsView,
    "circleChat.streamEntry": (args) =>
      argOf(args, "key") === CHAT_CALL_ID ? view(CHAT_CALL_ENTRY) : undefined,
    "circleChat.stream": chatStreamView,
  };
