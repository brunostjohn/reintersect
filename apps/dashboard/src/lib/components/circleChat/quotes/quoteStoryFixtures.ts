// i18n-ignore-file: story fixture messages standing in for a circle chat about launch week
import type { JSONContent } from "@tiptap/core";
import type { ChatAuthor, ChatMessageRow } from "$lib/components/circleChat/types";
import { quoteNode } from "@reintersect/tiptap/isomorphic";
import {
  KAI_ASKS,
  message,
  replyTarget,
  STORY_LABELS,
  STORY_PEOPLE,
} from "$lib/components/circleChat/chat/chatStoryFixtures";

const QUOTED = "did you change the sender name";

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

export const MIRA_PRICING = message({
  id: "mira-pricing-note",
  author: STORY_PEOPLE.MIRA,
  minutes: 30,
  conversation: STORY_LABELS.PRICING,
  text: [
    "Annual toggle is gone from staging. Monthly reads cleaner and the comparison table finally fits on a phone without scrolling sideways.",
  ],
});

export const THEO_QUOTE_REPLY = message({
  id: "theo-quote-reply",
  author: STORY_PEOPLE.THEO,
  minutes: 40,
  conversation: STORY_LABELS.TYPING,
  replyTo: replyTarget(KAI_ASKS),
  content: {
    type: "doc",
    content: [
      quoteNode({
        source: { kind: "reply", id: KAI_ASKS.messageId },
        anchor: { exact: QUOTED, prefix: "@Theo ", suffix: " in Loops last week?", start: 6 },
        content: [paragraph(QUOTED)],
      }),
      paragraph("Yes, Thursday. It says Reintersect now instead of my name."),
    ],
  },
});

export const QUOTE_STREAM: ReadonlyArray<ChatMessageRow> = [KAI_ASKS, THEO_QUOTE_REPLY];

export const QUOTE_SELECT: ReadonlyArray<ChatMessageRow> = [KAI_ASKS, MIRA_PRICING];

const citedAuthor = ({ actorId, name }: ChatAuthor) => ({
  id: actorId,
  kind: "member" as const,
  name,
  imageUrl: undefined,
});

const cited = (row: ChatMessageRow) => ({
  href: `#chat-${row.messageId}`,
  message: {
    authorId: row.author.actorId,
    author: citedAuthor(row.author),
    content: row.sourceContent,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
  },
});

export const CITED_MESSAGES = new Map([
  [KAI_ASKS.messageId, cited(KAI_ASKS)],
  [MIRA_PRICING.messageId, cited(MIRA_PRICING)],
]);
