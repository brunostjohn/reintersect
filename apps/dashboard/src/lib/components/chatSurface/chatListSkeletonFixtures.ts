import type { ChatMessageRow, InlineReplyTarget } from "$lib/components/circleChat/types";
import {
  message,
  STORY_LABELS,
  STORY_PEOPLE,
} from "$lib/components/circleChat/chat/chatStoryFixtures";
import { TRAY_PAIR } from "$lib/components/circleChat/tray/trayStoryFixtures";

const { ADA, KAI, MIRA, THEO } = STORY_PEOPLE;

const replyTo = (original: ChatMessageRow): InlineReplyTarget => ({
  kind: "message",
  messageId: original.messageId,
  streamEntryId: original.entryId,
  author: original.author,
  snippet: original.plainText,
  attachmentCount: original.attachments.length,
});

const PAGE_COPY = message({
  id: "skeleton-page-copy",
  author: MIRA,
  minutes: 1300,
  conversation: STORY_LABELS.PRICING,
  text: ["Pricing page copy is in the doc now, comments welcome before I hand it to design"],
});

const TOGGLE = message({
  id: "skeleton-toggle",
  author: MIRA,
  minutes: 1299,
  text: ["Mostly the annual toggle wording."],
});

const MONEY = message({
  id: "skeleton-money",
  author: THEO,
  minutes: 1290,
  text: [
    "I read it twice. The annual toggle should say what you save in money, not percent, and the comparison table needs the seat limit on the free plan too.",
  ],
});

const AGREE = message({
  id: "skeleton-agree",
  author: ADA,
  minutes: 1275,
  replyTo: replyTo(MONEY),
  text: ["Agree on money. Percent always reads as a trick."],
});

const MOCKS = message({
  id: "skeleton-mocks",
  author: ADA,
  minutes: 1274,
  text: ["I can mock both versions tonight so we compare them side by side tomorrow"],
});

const PHOTOS = message({
  id: "skeleton-photos",
  author: KAI,
  minutes: 1250,
  text: ["Photos from the offsite."],
});

const WHITEBOARD = message({
  id: "skeleton-whiteboard",
  author: KAI,
  minutes: 1249,
  text: ["Whiteboard from the pricing session is the second one here"],
  attachments: TRAY_PAIR,
});

const STICKIES = message({
  id: "skeleton-stickies",
  author: KAI,
  minutes: 1248,
  text: ["Can someone keep the sticky notes?"],
});

const MORNING = message({
  id: "skeleton-morning",
  author: MIRA,
  minutes: 125,
  conversation: STORY_LABELS.VENDOR,
  text: ["Morning! Updated the page with the money wording, the table still needs the seat limit"],
});

const FAQ = message({
  id: "skeleton-faq",
  author: MIRA,
  minutes: 124,
  text: [
    "Also moved the FAQ under the table since three people asked where refunds were explained. If anyone hates it I can move it back before Thursday.",
  ],
});

const SEAT_LIMIT = message({
  id: "skeleton-seat-limit",
  author: THEO,
  minutes: 60,
  replyTo: replyTo(FAQ),
  text: ["Looks good. I'll add the seat limit."],
});

const FIGMA = message({
  id: "skeleton-figma",
  author: ADA,
  minutes: 31,
  text: ["Mocks are in Figma, both versions, linked from the pricing doc"],
});

const VERDICT = message({
  id: "skeleton-verdict",
  author: ADA,
  minutes: 30,
  text: ["The money version wins for me, by a lot"],
});

export const SKELETON_STORY_ROWS: ReadonlyArray<ChatMessageRow> = [
  PAGE_COPY,
  TOGGLE,
  MONEY,
  AGREE,
  MOCKS,
  PHOTOS,
  WHITEBOARD,
  STICKIES,
  MORNING,
  FAQ,
  SEAT_LIMIT,
  FIGMA,
  VERDICT,
];

export const SKELETON_STORY_STARTS: ReadonlyArray<string> = [
  PAGE_COPY.messageId,
  MORNING.messageId,
];
