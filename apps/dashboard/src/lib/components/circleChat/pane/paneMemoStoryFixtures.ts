// i18n-ignore-file: storybook fixtures, the memo transcript and summary are sample user content
import type { VoiceMemoSource } from "$lib/components/circleChat/tray/types";
import type { ConversationSpec } from "./paneStoryFixtures";
import type { StoryViewFor } from "./paneStoryViews";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option } from "effect";
import { storyVoiceAttrs } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
import { memberIdOf, postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
import { commentIdOf, personIn, storyEvents } from "./paneStoryFixtures";
import { BACKEND_CARDS, decodeStoryArgs, LOADING_ONE, page, view } from "./paneStoryViews";

export type PaneMemoTitles = "ready" | "slow";

const MEMO_MESSAGE = "w060";

const MEMO_AUTHOR = "theo";

const MEMO_ATTRS = storyVoiceAttrs(24_000);

const MEMO_SPEAKER = "speaker-pane-memo";

const MEMO_LINES = [
  "Changelog has the retry note now, so 0.9 is nearly ready to tag.",
  "The per-key rate limit default still needs Kai's sign-off before it ships.",
  "And the webhook retry window should match what we put in the docs.",
];

const ALSO_IN = ["rate-limits", "webhook-timeouts"];

const storyMemo = (spec: ConversationSpec): VoiceMemoSource => ({
  id: `memo-${spec.key}`,
  fileUploadId: MEMO_ATTRS.id,
  senderMemberId: memberIdOf(MEMO_AUTHOR),
  durationMs: MEMO_ATTRS.durationMs,
  status: "ready",
  summary: {
    version: 1,
    headline: "SDK 0.9 is nearly ready to tag",
    gist: "Theo is waiting on the rate limit sign-off and wants the webhook retry window to match the docs.",
    topics: [
      { title: "SDK 0.9 release", summary: "The changelog is ready.", segmentSeqs: [0] },
      { title: "Rate limits", summary: "Needs Kai's sign-off.", segmentSeqs: [1] },
      { title: "Webhook retries", summary: "Match the docs.", segmentSeqs: [2] },
    ],
    items: [],
  },
  speakers: [
    {
      id: MEMO_SPEAKER,
      index: 0,
      personId: `person-${MEMO_AUTHOR}`,
      resolution: "confirmed",
      person: {
        id: `person-${MEMO_AUTHOR}`,
        name: personIn(spec.script, MEMO_AUTHOR).name,
        kind: "member",
        memberId: memberIdOf(MEMO_AUTHOR),
      },
    },
  ],
  segments: Array.map(MEMO_LINES, (text, seq) => ({
    id: `segment-pane-memo-${seq}`,
    seq,
    speakerId: MEMO_SPEAKER,
    startMs: seq * 8000,
    endMs: seq * 8000 + 7000,
    text,
  })),
  topicEvents: Array.map([spec.key, ...ALSO_IN], (key, voiceMemoTopicIndex) => ({
    rootPostId: postIdOf(key),
    voiceMemoTopicIndex,
  })),
});

const memoEvents = (spec: ConversationSpec) => {
  const carrier = commentIdOf(spec.script, MEMO_MESSAGE);
  const memo = storyMemo(spec);

  return Array.map(storyEvents(spec), (event) =>
    "reply" in event && event.replyId === carrier
      ? {
          ...event,
          reply: {
            ...event.reply,
            content: { type: "doc", content: [voiceMemoNode(MEMO_ATTRS)] },
            voiceMemos: [memo],
          },
        }
      : event,
  );
};

interface PaneMemoViewOptions {
  readonly spec: ConversationSpec;
  readonly titles: PaneMemoTitles;
  readonly viewFor: StoryViewFor;
}

export const withPaneVoiceMemo = ({ spec, titles, viewFor }: PaneMemoViewOptions): StoryViewFor => {
  const events = memoEvents(spec);
  const postId = postIdOf(spec.key);

  return (queryName, args) => {
    const decoded = Option.getOrUndefined(decodeStoryArgs(args));

    if (queryName === "circleChat.relatedCard") {
      return titles === "slow" ? LOADING_ONE : view(BACKEND_CARDS.get(decoded?.postId ?? "")?.card);
    }
    if (decoded?.postId !== postId) return viewFor(queryName, args);
    if (queryName === "circleChat.paneEvents") return view(page(events, args));
    if (queryName === "circleChat.paneEvent") {
      return view(
        events.find(({ id, replyId }) => id === decoded.rowKey || replyId === decoded.rowKey),
      );
    }

    return viewFor(queryName, args);
  };
};
