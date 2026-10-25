import type { CircleChatCardRow } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { RowContext } from "$lib/components/circleChat/rowSources";
import type {
  ChatAuthor,
  ConversationCard,
  StatusHistoryItem,
} from "$lib/components/circleChat/types";
import type { ActorSource } from "$lib/identity/actorIdentity";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Order, pipe, String } from "effect";
import { messageContent } from "$lib/components/circleChat/rowContent";
import { chatAuthor } from "$lib/components/circleChat/rowLabels";

type CardPost = NonNullable<CircleChatCardRow["post"]>;

export interface PaneOpeningSource
  extends Pick<CardPost, "id" | "content" | "authorId" | "createdAt" | "updatedAt" | "fromChat"> {
  readonly author?: ActorSource | undefined;
}

export interface PaneOpening {
  readonly postId: string;
  readonly author: ChatAuthor;
  readonly createdAt: number;
  readonly content: JSONContent;
  readonly memoKey: string;
}

export interface PanePerson {
  readonly author: ChatAuthor;
  readonly waiting: boolean;
  readonly started: boolean;
}

export interface PaneDecision {
  readonly id: string;
  readonly title: string;
}

export interface PaneDecisionBody {
  readonly id: string;
  readonly title: string;
  readonly statement: string;
  readonly document: JSONContent;
  readonly updatedAt: number;
}

export interface PaneAgreement {
  readonly statement: string;
  readonly at: number;
}

interface DecisionSource {
  readonly currentDecision?: { readonly id: string; readonly titleText: string } | undefined;
}

export interface DecisionBodyRow {
  readonly id: string;
  readonly titleText: string;
  readonly summaryText: string;
  readonly document: unknown;
  readonly updatedAt: number;
}

interface DecisionBodySource {
  readonly currentDecision?: DecisionBodyRow | undefined;
}

interface AgreementSource {
  readonly agreedStatement?: string | null | undefined;
  readonly agreedAt?: number | null | undefined;
}

const MEDIA_NODE_TYPES = new Set(["image", "file", "video", "poll", "table", "codeBlock"]);

const hasBody = (content: JSONContent) =>
  plainTextFromContent(content).trim() !== "" ||
  Array.some(content.content ?? [], (node) => MEDIA_NODE_TYPES.has(node.type ?? ""));

export const paneOpening = (post: PaneOpeningSource | undefined, { viewerId }: RowContext) =>
  pipe(
    Option.fromNullable(post),
    Option.filter((source) => !source.fromChat),
    Option.map((source) => ({ source, content: messageContent(source.content) })),
    Option.filter(({ content }) => hasBody(content)),
    Option.map(
      ({ source, content }): PaneOpening => ({
        postId: source.id,
        author: chatAuthor({ actor: source.author, fallbackId: source.authorId, viewerId }),
        createdAt: source.createdAt,
        content,
        memoKey: `${source.id}:${source.updatedAt}`,
      }),
    ),
    Option.getOrNull,
  );

const personOrder = Order.combine(
  Order.mapInput(Order.reverse(Order.boolean), ({ waiting }: PanePerson) => waiting),
  Order.mapInput(Order.reverse(Order.boolean), ({ started }: PanePerson) => started),
);

export const panePeople = (card: ConversationCard) => {
  const waiting = new Set(Array.map(card.status.waitingOn, ({ actorId }) => actorId));
  const everyone = Array.dedupeWith(
    [...card.participants, ...card.status.waitingOn],
    (a, b) => a.actorId === b.actorId,
  );

  return Array.sort(
    Array.map(
      everyone,
      (author): PanePerson => ({
        author,
        waiting: waiting.has(author.actorId),
        started: author.actorId === card.startedBy.actorId,
      }),
    ),
    personOrder,
  );
};

const waitingFirst = Order.mapInput(
  Order.reverse(Order.boolean),
  ({ waiting }: PanePerson) => waiting,
);

export const withWaitingAuthors = (
  people: ReadonlyArray<PanePerson>,
  waiting: ReadonlyArray<ChatAuthor>,
) => {
  const waitingPeople = Array.map(
    waiting,
    (author): PanePerson => ({ author, waiting: true, started: false }),
  );

  return Array.sort(
    Array.dedupeWith(
      [...people, ...waitingPeople],
      (first, second) => first.author.actorId === second.author.actorId,
    ),
    waitingFirst,
  );
};

export const paneDecision = (post: DecisionSource | undefined) =>
  pipe(
    Option.fromNullable(post?.currentDecision),
    Option.map(({ id, titleText }): PaneDecision => ({ id, title: titleText })),
    Option.getOrNull,
  );

export const decisionBody = (decision: DecisionBodyRow): PaneDecisionBody => ({
  id: decision.id,
  title: decision.titleText,
  statement: decision.summaryText,
  document: messageContent(decision.document),
  updatedAt: decision.updatedAt,
});

export const paneDecisionBody = (post: DecisionBodySource | undefined) =>
  pipe(Option.fromNullable(post?.currentDecision), Option.map(decisionBody), Option.getOrNull);

export const paneAgreement = (card: AgreementSource | undefined) =>
  pipe(
    Option.all({
      statement: Option.filter(Option.fromNullable(card?.agreedStatement), String.isNonEmpty),
      at: Option.fromNullable(card?.agreedAt),
    }),
    Option.getOrNull,
  );

export const renewsAgreement = ({ previousPhase, status }: StatusHistoryItem) =>
  previousPhase === "agreed" && status.phase === "agreed";

export const agreedStatementFor = (item: StatusHistoryItem, agreement: PaneAgreement | null) =>
  agreement !== null && agreement.at === item.status.changedAt ? agreement.statement : null;
