// i18n-ignore-file: storybook fixtures standing in for a voice memo quoted in a story's message run
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { Duration, Match } from "effect";
import {
  STORY_MEMO_PENDING,
  STORY_MEMO_PROBABLE,
  STORY_MEMO_THREE_VOICES,
  storyVoiceAttrs,
} from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
import { messageSource } from "$lib/story/chatPlayground/chatRowFixtures";
import { LIVE_NOW, LIVE_TEAM, LIVE_VIEWER } from "./storyLiveFixtures";

export type LiveMemoScenario = "ready" | "probable" | "pending" | "missing";

export const LIVE_MEMO_MESSAGE_ID = "run-message-memo";

const MEMO_NOTE = "Notes from the Acme call before Thursday.";

const liveMemos = (scenario: LiveMemoScenario) =>
  Match.value(scenario).pipe(
    Match.when("ready", () => [STORY_MEMO_THREE_VOICES]),
    Match.when("probable", () => [STORY_MEMO_PROBABLE]),
    Match.when("pending", () => [STORY_MEMO_PENDING]),
    Match.when("missing", () => []),
    Match.exhaustive,
  );

export const liveMemoMessage = (scenario: LiveMemoScenario) => ({
  ...messageSource({
    id: LIVE_MEMO_MESSAGE_ID,
    person: LIVE_VIEWER,
    text: MEMO_NOTE,
    createdAt: LIVE_NOW - Duration.toMillis(Duration.minutes(1)),
    postId: null,
    filing: "machine",
  }),
  content: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: MEMO_NOTE }] },
      voiceMemoNode(storyVoiceAttrs(STORY_MEMO_THREE_VOICES.durationMs)),
    ],
  },
  voiceMemos: liveMemos(scenario),
  teamId: LIVE_TEAM.id,
  updatedAt: LIVE_NOW,
});
