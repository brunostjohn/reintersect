import type { JSONContent } from "@tiptap/core";
import type { ChatNeighbour } from "@/components/chat/model/chatGrouping";
import type {
  ChatMessageRow,
  ConversationLabel,
  LinkedRecord,
  ProactiveMessage,
  RelatedConversation,
} from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { conversationPath } from "@reintersect/effect/schema";
import { Array, Option, pipe } from "effect";
import { CHAT_SIZE } from "@/components/chat/model/chatSize";

export type ProactiveDisplay = "open" | "acknowledged" | "folded";

export type ProactiveCitation =
  | { readonly kind: "decision"; readonly key: string; readonly decision: LinkedRecord }
  | {
      readonly kind: "conversation";
      readonly key: string;
      readonly conversation: RelatedConversation;
    }
  | { readonly kind: "message"; readonly key: string; readonly messageId: string };

type CitedProactive = Pick<ProactiveMessage, "decision" | "related" | "citationMessageIds">;

interface CitationBylineOptions {
  readonly name: string;
  readonly at: number;
  readonly now: number;
}

interface ProactiveAnchorOptions {
  readonly row: Pick<ChatMessageRow, "conversation">;
  readonly previous: ChatNeighbour;
}

interface AnnotationCitationsOptions {
  readonly proactive: CitedProactive;
  readonly anchor: string | null;
  readonly conversation: ConversationLabel | null;
}

interface AnnotationBodyInsetOptions {
  readonly proactive: Pick<ProactiveMessage, "dismissed" | "feedback">;
  readonly hooked: boolean;
}

const CITATION_LOCALE = "en-US";
const HOOK_INSET = 20;
const FEEDBACK_BUTTON = 24;
const FEEDBACK_GAP = 2;
const FEEDBACK_PULL = 4;
const FEEDBACK_ROW_GAP = 8;
const DAY_MS = 86_400_000;
const WEEKDAY_SPAN_DAYS = 7;

const WEEKDAY_FORMAT = new Intl.DateTimeFormat(CITATION_LOCALE, { weekday: "long" });
const DATE_FORMAT = new Intl.DateTimeFormat(CITATION_LOCALE, { month: "short", day: "numeric" });
const DATE_WITH_YEAR_FORMAT = new Intl.DateTimeFormat(CITATION_LOCALE, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);

const sameYear = (first: number, second: number) =>
  new Date(first).getFullYear() === new Date(second).getFullYear();

export const citationByline = ({ name, at, now }: CitationBylineOptions) => {
  const daysAgo = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);

  if (daysAgo <= 0) return m.circle_chat_machine_proactive_by_today({ name });
  if (daysAgo === 1) return m.circle_chat_machine_proactive_by_yesterday({ name });
  if (daysAgo < WEEKDAY_SPAN_DAYS) {
    return m.circle_chat_machine_proactive_by_day({ name, day: WEEKDAY_FORMAT.format(at) });
  }

  const day = sameYear(at, now) ? DATE_FORMAT.format(at) : DATE_WITH_YEAR_FORMAT.format(at);

  return m.circle_chat_machine_proactive_by_day({ name, day });
};

export const proactiveDisplay = ({
  dismissed,
  feedback,
}: Pick<ProactiveMessage, "dismissed" | "feedback">): ProactiveDisplay => {
  if (dismissed) return "folded";

  return feedback === "helpful" ? "acknowledged" : "open";
};

export const proactiveCitations = (proactive: CitedProactive): ReadonlyArray<ProactiveCitation> => [
  ...Option.toArray(
    Option.map(
      Option.fromNullable(proactive.decision),
      (decision): ProactiveCitation => ({
        kind: "decision",
        key: `decision:${decision.id}`,
        decision,
      }),
    ),
  ),
  ...Option.toArray(
    Option.map(
      Option.fromNullable(proactive.related),
      (conversation): ProactiveCitation => ({
        kind: "conversation",
        key: `conversation:${conversation.postId}`,
        conversation,
      }),
    ),
  ),
  ...Array.map(
    Array.dedupe(proactive.citationMessageIds),
    (messageId): ProactiveCitation => ({ kind: "message", key: `message:${messageId}`, messageId }),
  ),
];

export const proactiveAnchor = ({ row, previous }: ProactiveAnchorOptions) =>
  pipe(
    Option.fromNullable(previous),
    Option.filter((candidate): candidate is ChatMessageRow => candidate.kind === "message"),
    Option.filter(
      (candidate) =>
        candidate.proactive === null &&
        candidate.conversation?.conversationId === row.conversation?.conversationId,
    ),
    Option.map(({ messageId }) => messageId),
    Option.getOrNull,
  );

const citesConversation = (citations: ReadonlyArray<ProactiveCitation>, postId: string) =>
  Array.some(
    citations,
    (citation) => citation.kind === "conversation" && citation.conversation.postId === postId,
  );

export const annotationCitations = ({
  proactive,
  anchor,
  conversation,
}: AnnotationCitationsOptions): ReadonlyArray<ProactiveCitation> => {
  const cited = Array.filter(
    proactiveCitations(proactive),
    (citation) => citation.kind !== "message" || citation.messageId !== anchor,
  );
  const context = pipe(
    Option.fromNullable(conversation),
    Option.filter(
      ({ conversationId }) => anchor === null && !citesConversation(cited, conversationId),
    ),
    Option.map(
      (label): ProactiveCitation => ({
        kind: "conversation",
        key: `conversation:${label.conversationId}`,
        conversation: {
          postId: label.conversationId,
          title: label.title,
          circleName: null,
          circleEmoji: null,
          href: label.href,
        },
      }),
    ),
  );

  return [...Option.toArray(context), ...cited];
};

export const relatedElsewhere = (related: RelatedConversation, teamSlug: string) =>
  related.href !== null &&
  related.circleName !== null &&
  related.href !== conversationPath({ postId: related.postId, teamSlug });

const isPlainText = (node: JSONContent) =>
  node.type === "text" && (node.marks === undefined || node.marks.length === 0);

export const plainTextNote = (content: JSONContent | null) =>
  content === null ||
  Array.every(
    content.content ?? [],
    (node) => node.type === "paragraph" && Array.every(node.content ?? [], isPlainText),
  );

const feedbackInset = ({ dismissed, feedback }: AnnotationBodyInsetOptions["proactive"]) => {
  if (dismissed) return 0;

  const slots = feedback === "helpful" ? 2 : 3;

  return slots * FEEDBACK_BUTTON + (slots - 1) * FEEDBACK_GAP - FEEDBACK_PULL + FEEDBACK_ROW_GAP;
};

export const annotationBodyInset = ({ proactive, hooked }: AnnotationBodyInsetOptions) =>
  CHAT_SIZE.proactiveInset + (hooked ? HOOK_INSET : 0) + feedbackInset(proactive);
