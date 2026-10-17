import type { ActorIdentityRow } from "@reintersect/database";
import type { ConnectViewAuthor } from "@reintersect/effect/schema";
import type { PublicChatCard, PublicChatItem, PublicChatMessage } from "@reintersect/effect/types";
import type { PublicEventRow } from "./chatRows";
import { conversationTurnState } from "@reintersect/database/turnState";
import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { Array, DateTime, HashMap, Match, Option, pipe } from "effect";
import { optionalDateTime } from "#connect/viewSummary";
import { runState } from "./chatRuns";

export interface ConversationItemsOptions {
  readonly events: ReadonlyArray<PublicEventRow>;
  readonly messages: ReadonlyArray<PublicChatMessage>;
  readonly card: Pick<PublicChatCard, "id" | "agreed" | "decision">;
  readonly authorOf: (author: ActorIdentityRow) => ConnectViewAuthor;
}

const eventAt = (id: string) => DateTime.unsafeMake(isUlid(id) ? decodeUlidTime(id) : 0);

const itemAt = (item: PublicChatItem) => (item._tag === "message" ? item.createdAt : item.at);

const sameCall = (left: PublicChatItem, right: PublicChatItem) =>
  left._tag === "call" && right._tag === "call" && left.id === right.id;

const withAgreedMoment = (
  items: ReadonlyArray<PublicChatItem>,
  { id, agreed }: ConversationItemsOptions["card"],
) =>
  Option.match(Option.fromNullable(agreed), {
    onNone: () => items,
    onSome: ({ statement, at }) => {
      const index = Option.match(
        Array.findLastIndex(items, (item) => DateTime.lessThanOrEqualTo(itemAt(item), at)),
        { onNone: () => 0, onSome: (last) => last + 1 },
      );

      return [
        ...Array.take(items, index),
        { _tag: "agreed", id: `agreed:${id}`, at, statement } satisfies PublicChatItem,
        ...Array.drop(items, index),
      ];
    },
  });

export const conversationItems = ({
  events,
  messages,
  card,
  authorOf,
}: ConversationItemsOptions) => {
  const messagesById = HashMap.fromIterable(
    Array.map(messages, (message) => [message.id, message] as const),
  );

  const itemOf = (event: PublicEventRow) =>
    Match.value(event.kind).pipe(
      Match.withReturnType<Option.Option<PublicChatItem>>(),
      Match.when("reply", () =>
        pipe(
          Option.fromNullable(event.reply),
          Option.flatMap(({ id }) => HashMap.get(messagesById, id)),
          Option.map((message): PublicChatItem => ({ _tag: "message", ...message })),
        ),
      ),
      Match.whenOr("postResolved", "postDecisionUpdated", () =>
        pipe(
          Option.fromNullable(event.decision),
          Option.filter(({ id }) => id === card.decision?.id),
          Option.map(
            ({ id, titleText }): PublicChatItem => ({
              _tag: "decision",
              id: event.id,
              at: eventAt(event.id),
              decisionId: id,
              title: titleText,
            }),
          ),
        ),
      ),
      Match.whenOr("callStarted", "callEnded", "callMoved", () =>
        Option.map(
          Option.fromNullable(event.call),
          (call): PublicChatItem => ({
            _tag: "call",
            id: call.id,
            at: eventAt(event.id),
            title: call.title,
            startedAt: optionalDateTime(call.startedAt),
            durationSeconds: call.durationSeconds,
            participantCount: call._count.participants,
          }),
        ),
      ),
      Match.when("callTopic", () =>
        Option.some<PublicChatItem>({
          _tag: "callTopic",
          id: event.id,
          at: eventAt(event.id),
          callTitle: event.call?.title ?? null,
        }),
      ),
      Match.when("agentExecutionStarted", () =>
        Option.map(
          Option.fromNullable(event.agentConversation),
          (run): PublicChatItem => ({
            _tag: "run",
            id: event.id,
            at: eventAt(event.id),
            title: run.title,
            state: runState(conversationTurnState(run)),
            startedBy: Option.getOrNull(
              Option.map(Option.fromNullable(run.member.actor), authorOf),
            ),
          }),
        ),
      ),
      Match.orElse(() => Option.none()),
    );

  return withAgreedMoment(Array.dedupeWith(Array.filterMap(events, itemOf), sameCall), card);
};
