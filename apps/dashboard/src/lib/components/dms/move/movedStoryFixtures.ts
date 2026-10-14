// i18n-ignore-file: story fixture content standing in for messages moved out of a DM
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ChatMessageRow, ChatRow } from "$lib/components/circleChat/types";
import { Array, Option } from "effect";
import { CHAT_STORY_NOW, message } from "$lib/components/circleChat/chat/chatStoryFixtures";
import { storyEvents } from "$lib/components/circleChat/pane/paneStoryFixtures";
import { BACKEND_SPECS, SHORT, STORY_NOW } from "$lib/components/circleChat/pane/paneStorySpecs";
import {
  decodeStoryArgs,
  page,
  paneViewFor,
  storyCards,
  view,
} from "$lib/components/circleChat/pane/paneStoryViews";
import {
  ADA,
  KAI,
  LABELS,
  MIRA,
  THEO,
} from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";

const MINUTE = 60_000;

const DAY = 86_400_000;

const OFFSITE = {
  ...LABELS.discussing,
  conversationId: "offsite-date",
  title: "Move the offsite to the 24th",
  titleSource: "person" as const,
};

const MOVED_AT = CHAT_STORY_NOW - 30 * MINUTE;

const dayAt = (daysBefore: number, hour: number, minute: number) => {
  const day = new Date(CHAT_STORY_NOW - daysBefore * DAY);

  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute).getTime();
};

interface MovedOptions {
  readonly id: string;
  readonly author: ChatMessageRow["author"];
  readonly saidAt: number;
  readonly order: number;
  readonly text: string;
}

const moved = ({ id, author, saidAt, order, text }: MovedOptions): ChatMessageRow => ({
  ...message({ id, author, minutes: 30, conversation: OFFSITE, text: [text] }),
  createdAt: MOVED_AT + order,
  updatedAt: MOVED_AT + order,
  saidAt,
});

export const MOVED_FIRST_ID = "moved-ask";

export const MOVED_STREAM_STARTS: ReadonlyArray<string> = [MOVED_FIRST_ID];

export const MOVED_STREAM_ROWS: ReadonlyArray<ChatRow> = [
  message({ id: "ada-morning", author: ADA, minutes: 190, text: ["morning all ☕"] }),
  message({
    id: "kai-heads-up",
    author: KAI,
    minutes: 31,
    text: ["moving the offsite thread in here so everyone can see it"],
  }),
  moved({
    id: MOVED_FIRST_ID,
    author: KAI,
    saidAt: dayAt(2, 14, 2),
    order: 0,
    text: "Can we move the offsite to the 24th? The venue has the terrace free that week.",
  }),
  moved({
    id: "moved-confirm",
    author: THEO,
    saidAt: dayAt(2, 14, 6),
    order: 1,
    text: "Works for me. I'll confirm with the team by Monday.",
  }),
  moved({
    id: "moved-contract",
    author: KAI,
    saidAt: dayAt(1, 10, 15),
    order: 2,
    text: "Great. I'll send the signed contract tomorrow.",
  }),
  moved({
    id: "moved-catering",
    author: KAI,
    saidAt: dayAt(1, 10, 16),
    order: 3,
    text: "And I'll sort the catering quote.",
  }),
  message({
    id: "kai-after",
    author: KAI,
    minutes: 29,
    conversation: OFFSITE,
    text: ["that's the whole thread, shout if the 24th clashes with anything"],
  }),
  message({
    id: "mira-after",
    author: MIRA,
    minutes: 12,
    conversation: OFFSITE,
    text: ["the 24th works with the launch dates too"],
  }),
];

const PANE_SPEC = SHORT;

export const MOVED_PANE_POST_ID = postIdOf(PANE_SPEC.key);

export const MOVED_PANE_NOW = STORY_NOW;

const PANE_MOVED_AT = STORY_NOW - 20 * MINUTE;

const paneDayAt = (daysBefore: number, offsetMinutes: number) => {
  const day = new Date(STORY_NOW - daysBefore * DAY);

  return (
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10, 0).getTime() +
    offsetMinutes * MINUTE
  );
};

const PANE_SOURCE = storyEvents(PANE_SPEC);

const PANE_SPLIT = Math.ceil(PANE_SOURCE.length / 2);

const PANE_EVENTS = Array.map(PANE_SOURCE, (event, index) =>
  "reply" in event
    ? {
        ...event,
        reply: {
          ...event.reply,
          createdAt: PANE_MOVED_AT + index,
          updatedAt: PANE_MOVED_AT + index,
          saidAt:
            index < PANE_SPLIT ? paneDayAt(2, index * 3) : paneDayAt(1, (index - PANE_SPLIT) * 3),
        },
      }
    : event,
);

const paneCards = storyCards(
  Array.map(BACKEND_SPECS, (each) => (each.key === PANE_SPEC.key ? PANE_SPEC : each)),
);

const basePaneView = paneViewFor({ state: "ready", cards: paneCards });

export const movedPaneViewFor = (queryName: string | undefined, args: unknown): StoryZeroView => {
  const decoded = Option.getOrUndefined(decodeStoryArgs(args));
  if (decoded?.postId !== MOVED_PANE_POST_ID) return basePaneView(queryName, args);
  if (queryName === "circleChat.paneEvents") return view(page(PANE_EVENTS, args));
  if (queryName === "circleChat.paneEvent") {
    return view(
      PANE_EVENTS.find((event) => event.id === decoded.rowKey || event.replyId === decoded.rowKey),
    );
  }

  return basePaneView(queryName, args);
};
