import type { JSONContent } from "@tiptap/core";
import type {
  AgreedNudge,
  ChatMessageRow,
  ChatRow,
  ConversationLabel,
  LinkedRecord,
  ProactiveMessage,
  RelatedConversation,
} from "$lib/components/circleChat/types";
import { m } from "@reintersect/copy/messages";
import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { isActiveDecisionRunStatus } from "@reintersect/decisions/utils";
import { conversationPath } from "@reintersect/effect/schema";
import {
  documentNode,
  findAgentBlocks,
  paragraphNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe, String } from "effect";

export type ProactiveDisplay = "open" | "acknowledged" | "folded";

export type ProactiveCitation =
  | { readonly kind: "decision"; readonly key: string; readonly decision: LinkedRecord }
  | {
      readonly kind: "conversation";
      readonly key: string;
      readonly conversation: RelatedConversation;
    }
  | { readonly kind: "message"; readonly key: string; readonly messageId: string };

export interface NudgeStack {
  readonly current: AgreedNudge | null;
  readonly others: ReadonlyArray<AgreedNudge>;
}

export interface DecisionRunSource {
  readonly id: string;
  readonly post?:
    | { readonly latestDecisionRun?: { readonly status: string } | null | undefined }
    | undefined;
}

interface CitationBylineOptions {
  readonly name: string;
  readonly at: number;
  readonly now: number;
}

interface NudgeStackOptions {
  readonly nudges: ReadonlyArray<AgreedNudge>;
  readonly selected: string | null;
}

interface ProactiveAnchorOptions {
  readonly row: Pick<ChatMessageRow, "conversation">;
  readonly previous: ChatRow | null | undefined;
}

interface AnnotationCitationsOptions {
  readonly proactive: Pick<ProactiveMessage, "decision" | "related" | "citationMessageIds">;
  readonly anchor: string | null;
  readonly conversation: ConversationLabel | null;
}

interface TriageRunBriefOptions {
  readonly text: string;
  readonly title: string;
  readonly href: string;
}

const CITATION_LOCALE = "en-US";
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

export const loopStripSince = (chatReadEntryId: string | null | undefined) =>
  pipe(Option.fromNullable(chatReadEntryId), Option.filter(isUlid), Option.map(decodeUlidTime));

export const focusesExactly = (
  focused: ReadonlyArray<string>,
  conversationIds: ReadonlyArray<string>,
) => {
  const wanted = new Set(conversationIds);

  return (
    wanted.size > 0 &&
    focused.length === wanted.size &&
    Array.every(focused, (conversationId) => wanted.has(conversationId))
  );
};

export const nudgeStack = ({ nudges, selected }: NudgeStackOptions): NudgeStack => {
  const current = pipe(
    Array.findFirst(nudges, (nudge) => nudge.postId === selected),
    Option.orElse(() => Array.head(nudges)),
    Option.getOrNull,
  );

  return {
    current,
    others:
      current === null ? [] : Array.filter(nudges, (nudge) => nudge.postId !== current.postId),
  };
};

export const writingDecisions = (rows: ReadonlyArray<DecisionRunSource>) =>
  new Set(
    Array.filterMap(rows, (row) =>
      isActiveDecisionRunStatus(row.post?.latestDecisionRun?.status)
        ? Option.some(row.id)
        : Option.none(),
    ),
  );

export const proactiveDisplay = ({
  dismissed,
  feedback,
}: Pick<ProactiveMessage, "dismissed" | "feedback">): ProactiveDisplay => {
  if (dismissed) return "folded";

  return feedback === "helpful" ? "acknowledged" : "open";
};

export const proactiveCitations = (
  proactive: Pick<ProactiveMessage, "decision" | "related" | "citationMessageIds">,
): ReadonlyArray<ProactiveCitation> => [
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

const isPlainText = (node: JSONContent) =>
  node.type === "text" && (node.marks === undefined || node.marks.length === 0);

export const plainTextNote = (content: JSONContent | null) =>
  content === null ||
  Array.every(
    content.content ?? [],
    (node) => node.type === "paragraph" && Array.every(node.content ?? [], isPlainText),
  );

export const triageRunBrief = ({ text, title, href }: TriageRunBriefOptions) =>
  documentNode([
    ...Array.filterMap(String.split(text, "\n"), (line) =>
      pipe(
        String.trim(line),
        Option.liftPredicate(String.isNonEmpty),
        Option.map(textParagraphNode),
      ),
    ),
    paragraphNode([textNode(title, [{ type: "link", attrs: { href } }])]),
  ]);

export const relatedElsewhere = (related: RelatedConversation, teamSlug: string) =>
  related.href !== null &&
  related.circleName !== null &&
  related.href !== conversationPath({ postId: related.postId, teamSlug });

export const runCardNeeded = ({
  run,
  sourceContent,
}: Pick<ChatMessageRow, "run" | "sourceContent">) =>
  run !== null &&
  !Array.some(
    findAgentBlocks(sourceContent),
    (block) => block.kind === "run" && block.id === run.runId,
  );
