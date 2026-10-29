// i18n-ignore-file: storybook fixtures standing in for circle messages, direct messages and an agent chat quoted in a story
import type { JSONContent } from "@tiptap/core";
import type { TrayFileSource } from "$lib/components/circleChat/rowContent";
import type { FixturePerson } from "$lib/story/chatPlayground/chatRowFixtures";
import { Array, Duration } from "effect";
import {
  DM_STORY_PARTNER,
  DM_STORY_VIEWER,
  dmStoryMessage,
} from "$lib/components/dms/dmStoryFixtures";
import { memberIdOf, memberRow, messageSource } from "$lib/story/chatPlayground/chatRowFixtures";
import { ADA, GRACE, KAI, LIVE_NOW, LIVE_TEAM, LIVE_VIEWER } from "./storyLiveFixtures";

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));

export const LIVE_LONG_MESSAGE_ID = "run-message-long";

export const LIVE_MEDIA_MESSAGE_ID = "run-message-media";

export const LIVE_BROKEN_IMAGE_MESSAGE_ID = "run-message-broken-image";

export const LIVE_RICH_MESSAGE_ID = "run-message-rich";

export const LIVE_MENTION_MESSAGE_ID = "run-message-mention";

export const LIVE_DM_MEMBER_IDS = [DM_STORY_PARTNER.id, DM_STORY_VIEWER.id] as const;

export const LIVE_AGENT_CONVERSATION_ID = "agent-chat-offline";

const LIVE_AGENT_CONVERSATION_TITLE = "Offline mode rollout";

const minutesAgo = (minutes: number) => LIVE_NOW - minutes * MINUTE_MS;

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const doc = (...blocks: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...blocks],
});

const listItem = (...blocks: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "listItem",
  content: [...blocks],
});

const RICH_CONTENT = doc(
  paragraph("Before 3.2 goes to TestFlight:"),
  {
    type: "bulletList",
    content: [
      listItem({
        type: "paragraph",
        content: [
          { type: "text", text: "Turn on " },
          { type: "text", text: "offlineMode", marks: [{ type: "code" }] },
          { type: "text", text: " for the beta group" },
        ],
      }),
      listItem(paragraph("Check the cache on an older phone"), {
        type: "orderedList",
        content: [listItem(paragraph("iPhone 8")), listItem(paragraph("iPad Air 2"))],
      }),
    ],
  },
  {
    type: "codeBlock",
    attrs: { language: "typescript" },
    content: [
      { type: "text", text: "const cacheLimit = 200 * MB;\nawait sync.start({ cacheLimit });" },
    ],
  },
  {
    type: "blockquote",
    content: [paragraph("Anything edited offline wins unless someone changed the same field.")],
  },
);

interface UploadOptions {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly stored: boolean;
  readonly size?: readonly [number, number];
  readonly blurhash?: string;
}

const upload = (options: UploadOptions): TrayFileSource => ({
  id: options.id,
  fileName: options.fileName,
  mimeType: options.mimeType,
  fileSize: options.fileSize,
  objectUrl: options.stored ? `uploads/${options.fileName}` : `unfinished/${options.fileName}`,
  width: options.size?.[0] ?? null,
  height: options.size?.[1] ?? null,
  blurhash: options.blurhash ?? null,
  pageCount: null,
  renderedPageCount: 0,
  imageAnimated: null,
});

const uploadNode = (type: "image" | "video" | "file", file: TrayFileSource): JSONContent => ({
  type,
  attrs: { id: file.id, src: file.id, title: file.fileName },
});

const PHONE_SHOT = upload({
  id: "upload-run-phone",
  fileName: "offline-banner.png",
  mimeType: "image/png",
  fileSize: 840_000,
  stored: false,
  size: [1170, 2532],
  blurhash: "LKO2?U%2Tw=w]~RBVZRi};RPxuwH",
});

const WALKTHROUGH = upload({
  id: "upload-run-walkthrough",
  fileName: "offline-walkthrough.mp4",
  mimeType: "video/mp4",
  fileSize: 31_000_000,
  stored: false,
  size: [1920, 1080],
});

const CRASH_LOG = upload({
  id: "upload-run-crash",
  fileName: "build-214-crash.pdf",
  mimeType: "application/pdf",
  fileSize: 640_000,
  stored: false,
});

const SETTINGS_SHOT = upload({
  id: "upload-run-settings",
  fileName: "settings-screen.png",
  mimeType: "image/png",
  fileSize: 1_200_000,
  stored: true,
  size: [1600, 900],
});

interface ShapedMessage {
  readonly id: string;
  readonly person: FixturePerson;
  readonly minutes: number;
  readonly content: JSONContent;
  readonly attachments: ReadonlyArray<TrayFileSource>;
}

const SHAPED_MESSAGES: ReadonlyArray<ShapedMessage> = [
  {
    id: LIVE_LONG_MESSAGE_ID,
    person: ADA,
    minutes: 9,
    content: doc(
      paragraph("Here's where offline mode landed after this week's testing."),
      paragraph(
        "Sync runs as soon as the app is back online. Anything edited offline wins unless someone changed the same field in the meantime, and then the newer edit wins.",
      ),
      paragraph(
        "The cache stays at 200 MB. If that turns out to be too much on older phones, the setting under Storage turns it off.",
      ),
    ),
    attachments: [],
  },
  {
    id: LIVE_MEDIA_MESSAGE_ID,
    person: KAI,
    minutes: 7,
    content: doc(
      paragraph("Build 214 on a phone, the walkthrough and the crash log."),
      uploadNode("image", PHONE_SHOT),
      uploadNode("video", WALKTHROUGH),
      uploadNode("file", CRASH_LOG),
    ),
    attachments: [PHONE_SHOT, WALKTHROUGH, CRASH_LOG],
  },
  {
    id: LIVE_MENTION_MESSAGE_ID,
    person: GRACE,
    minutes: 2,
    content: doc({
      type: "paragraph",
      content: [
        {
          type: "mention",
          attrs: { id: memberIdOf(LIVE_VIEWER.id), text: LIVE_VIEWER.name, itemType: "person" },
        },
        { type: "text", text: " can you post the TestFlight notes before lunch?" },
      ],
    }),
    attachments: [],
  },
  {
    id: LIVE_RICH_MESSAGE_ID,
    person: KAI,
    minutes: 3,
    content: RICH_CONTENT,
    attachments: [],
  },
  {
    id: LIVE_BROKEN_IMAGE_MESSAGE_ID,
    person: GRACE,
    minutes: 5,
    content: doc(
      paragraph("The settings screen from this morning."),
      uploadNode("image", SETTINGS_SHOT),
    ),
    attachments: [SETTINGS_SHOT],
  },
];

export const liveShapedRunMessages = (messageIds: ReadonlyArray<string>) =>
  Array.map(
    Array.filter(SHAPED_MESSAGES, ({ id }) => messageIds.includes(id)),
    ({ id, person, minutes, content, attachments }) => ({
      ...messageSource({
        id,
        person,
        text: "",
        createdAt: minutesAgo(minutes),
        postId: null,
        filing: "machine",
      }),
      content,
      attachments,
      teamId: LIVE_TEAM.id,
      updatedAt: LIVE_NOW,
    }),
  );

const DM_RUN = [
  dmStoryMessage({
    id: "dm-run-notes",
    from: DM_STORY_PARTNER,
    at: minutesAgo(31),
    text: "Can you take the TestFlight notes this time?",
  }),
  dmStoryMessage({
    id: "dm-run-offline",
    from: DM_STORY_PARTNER,
    at: minutesAgo(30),
    text: "Mostly the offline mode bits, I'll write up the rest.",
  }),
  dmStoryMessage({
    id: "dm-run-lunch",
    from: DM_STORY_VIEWER,
    at: minutesAgo(22),
    text: "On it, they'll be up before lunch.",
    reactions: [{ emoji: "🙏", by: DM_STORY_PARTNER }],
  }),
];

export const LIVE_DM_MESSAGE_IDS = Array.map(DM_RUN, ({ id }) => id);

export const liveDmRunMessages = (messageIds: ReadonlyArray<string>) =>
  Array.filter(DM_RUN, ({ id }) => messageIds.includes(id));

interface AgentTurnOptions {
  readonly id: string;
  readonly minutes: number;
  readonly text: string;
}

const AGENT_CONVERSATION = { conversationType: "reintersect" as const };

const personTurn = ({ id, minutes, text }: AgentTurnOptions) => ({
  id,
  conversationId: LIVE_AGENT_CONVERSATION_ID,
  userMessageId: `${id}-prompt`,
  assistantMessageId: null,
  conversation: AGENT_CONVERSATION,
  userMessage: {
    authorId: memberIdOf(GRACE.id),
    content: doc(paragraph(text)),
    createdAt: minutesAgo(minutes),
    author: memberRow(GRACE),
  },
  assistantMessage: null,
});

const agentTurn = ({ id, minutes, text }: AgentTurnOptions) => ({
  id,
  conversationId: LIVE_AGENT_CONVERSATION_ID,
  userMessageId: null,
  assistantMessageId: `${id}-reply`,
  conversation: AGENT_CONVERSATION,
  userMessage: null,
  assistantMessage: {
    createdAt: minutesAgo(minutes),
    transcriptSummary: { lastText: text, outcome: null },
  },
});

const AGENT_RUN = [
  personTurn({
    id: "agent-run-share",
    minutes: 44,
    text: "How many sessions are still on iOS 17?",
  }),
  agentTurn({
    id: "agent-run-answer",
    minutes: 43,
    text: "About 4% of sessions in the last 30 days, mostly on iPhone 8 and older iPads.",
  }),
  personTurn({
    id: "agent-run-follow",
    minutes: 40,
    text: "Draft a note for the release saying 3.2 needs iOS 18.",
  }),
  agentTurn({
    id: "agent-run-draft",
    minutes: 39,
    text: "Drafted it in the release notes under Requirements.",
  }),
];

export const LIVE_AGENT_MESSAGE_IDS = Array.map(AGENT_RUN, ({ id }) => id);

export const liveAgentConversation = (conversationId: string) => ({
  id: conversationId,
  title: LIVE_AGENT_CONVERSATION_TITLE,
});

export const liveAgentRunMessages = (messageIds: ReadonlyArray<string>) =>
  Array.filter(AGENT_RUN, ({ id }) => messageIds.includes(id));
