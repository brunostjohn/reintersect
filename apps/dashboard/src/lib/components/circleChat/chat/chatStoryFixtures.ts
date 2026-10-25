import type { JSONContent } from "@tiptap/core";
import type {
  AttachmentTrayItem,
  ChatAnchorRow,
  ChatAuthor,
  ChatCallRow,
  ChatMessageRow,
  ChatReplyHint,
  ConversationLabel,
  FilingState,
  InlineReplyTarget,
} from "$lib/components/circleChat/types";
import type { ReactionGroup } from "$lib/components/reactions/reactionActors";
import type { ChatReplyTarget } from "./chatInteraction.svelte";
import { Array } from "effect";
import {
  ADA,
  KAI,
  LABELS,
  MIRA,
  PERSON_TITLE,
  THEO,
} from "$lib/components/circleChat/primitives/primitiveStoryFixtures";

export const CHAT_STORY_NOW = new Date(2026, 9, 9, 15, 30).getTime();

const MINUTE = 60_000;

export const at = (minutesBefore: number) => CHAT_STORY_NOW - minutesBefore * MINUTE;

export const doc = (...paragraphs: ReadonlyArray<string>): JSONContent => ({
  type: "doc",
  content: Array.map(paragraphs, (text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});

export const gifDoc = (url: string): JSONContent => ({
  type: "doc",
  content: [{ type: "image", attrs: { src: url, alt: "GIF", width: 480, height: 270 } }],
});

interface ReactionOptions {
  readonly emoji: string;
  readonly by: ReadonlyArray<ChatAuthor>;
}

export const reaction = ({ emoji, by }: ReactionOptions): ReactionGroup => ({
  emoji,
  actors: Array.map(by, (author) => ({
    id: `${emoji}-${author.actorId}`,
    memberId: author.actorId,
    actorId: author.actorId,
    user: { id: `user-${author.actorId}`, name: author.name, firstName: author.shortName },
    anchorKeys: [],
    hasWholeReaction: true,
  })),
});

export const replyTarget = (original: ChatMessageRow): ChatReplyTarget => ({
  kind: "message",
  messageId: original.messageId,
  streamEntryId: original.entryId,
  author: original.author,
  snippet: original.plainText,
  attachmentCount: original.attachments.length,
});

interface MessageOptions {
  readonly id: string;
  readonly author: ChatAuthor;
  readonly minutes: number;
  readonly text?: ReadonlyArray<string>;
  readonly content?: JSONContent;
  readonly conversation?: ConversationLabel;
  readonly filing?: FilingState;
  readonly replyTo?: InlineReplyTarget;
  readonly attachments?: ReadonlyArray<AttachmentTrayItem>;
  readonly reactions?: ReadonlyArray<ReactionGroup>;
  readonly editedMinutes?: number;
  readonly isGif?: boolean;
  readonly hint?: ChatReplyHint;
}

const filingFor = (conversation: ConversationLabel | undefined): FilingState =>
  conversation === undefined
    ? { kind: "smallTalk" }
    : { kind: "filed", conversationId: conversation.conversationId, provisional: false };

export const message = (options: MessageOptions): ChatMessageRow => {
  const text = options.text ?? [];
  const content = options.content ?? doc(...text);
  const editedAt = options.editedMinutes === undefined ? null : at(options.editedMinutes);

  return {
    kind: "message",
    entryId: `entry-${options.id}`,
    messageId: options.id,
    createdAt: at(options.minutes),
    updatedAt: editedAt ?? at(options.minutes),
    editedAt,
    author: options.author,
    content: text.length > 0 || options.content ? content : null,
    sourceContent: content,
    plainText: text.join("\n"),
    isGif: options.isGif ?? false,
    replyTo: options.replyTo ?? null,
    attachments: options.attachments ?? [],
    reactions: options.reactions ?? [],
    filing: options.filing ?? filingFor(options.conversation),
    conversation: options.conversation ?? null,
    proactive: null,
    hint: options.hint ?? null,
    run: null,
  };
};

const PRICING = LABELS.agreed;
const TYPING = LABELS.waiting;

export const KAI_ASKS = message({
  id: "kai-asks",
  author: KAI,
  minutes: 42,
  conversation: TYPING,
  text: ["@Theo did you change the sender name in Loops last week?"],
});

export const STORY_PEOPLE = { ADA, KAI, MIRA, THEO };

export const STORY_LABELS = { PRICING, TYPING, SAML: PERSON_TITLE, VENDOR: LABELS.discussing };

export const STORY_ANCHOR: ChatAnchorRow = {
  kind: "anchor",
  entryId: "entry-anchor-launch",
  createdAt: at(60 * 26),
  author: ADA,
  conversation: {
    conversationId: "launch-checklist",
    title: "Launch checklist for Tuesday",
    titleSource: "person",
    status: LABELS.doing.status,
    href: "#conversation-launch-checklist",
  },
  opening: null,
  openingText:
    "Everything that has to be true before we hit publish on Tuesday: pricing page, invite emails, demo video, maker comment, status page. Shout if I missed something.",
  replyCount: 14,
  repliers: [KAI, MIRA, THEO],
  lastReplyAt: at(95),
  reactions: [],
};

interface CallOptions {
  readonly status: ChatCallRow["call"]["status"];
  readonly title: string | null;
  readonly minutes: number;
  readonly headline?: string;
  readonly nobodyJoined?: boolean;
  readonly instant?: boolean;
  readonly unnamedVoices?: number;
  readonly inRoom?: boolean;
}

export const callRow = ({
  status,
  title,
  minutes,
  headline,
  nobodyJoined = false,
  instant = false,
  unnamedVoices = 0,
  inRoom = false,
}: CallOptions): ChatCallRow => ({
  kind: "call",
  entryId: `entry-call-${status}-${minutes}`,
  createdAt: at(minutes),
  conversation: null,
  call: {
    callId: instant ? `call-${status}-instant` : `call-${status}`,
    postId: "launch-checklist",
    title,
    status,
    scheduledFor: status === "scheduled" && !instant ? at(-90) : null,
    startedAt: status === "scheduled" ? null : at(minutes),
    durationSeconds: status === "ended" ? 26 * 60 : null,
    nobodyJoined,
    startedBy: MIRA,
    participantCount: status === "scheduled" ? 0 : 4,
    inRoom,
    unnamedVoices,
    headline: headline ?? null,
    topics: [],
  },
});
