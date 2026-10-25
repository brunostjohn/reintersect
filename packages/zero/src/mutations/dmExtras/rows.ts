import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import type { DmAgentSystemData, DmMoveLinkSystemData, DmSystemData } from "./systemData.ts";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option } from "effect";
import { builder } from "#builder";
import { lockConversationPair } from "#mutations/locking";
import { afterLatestDirectMessage, latestDirectMessageAt } from "#mutations/message.utils";

export const EMPTY_DM_DOCUMENT = { type: "doc", content: [] };

export const dmPairOf = (left: string, right: string) =>
  left < right ? { memberAId: left, memberBId: right } : { memberAId: right, memberBId: left };

export const dmPairKey = (left: string, right: string) => {
  const { memberAId, memberBId } = dmPairOf(left, right);

  return `${memberAId}:${memberBId}`;
};

interface CountDmRowOptions {
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly conversationId: string;
  readonly createdAt: number;
  readonly unread: boolean;
}

const countDmRow = Effect.fn("dmExtras.countDmRow")(function* ({
  fromMemberId,
  toMemberId,
  conversationId,
  createdAt,
  unread,
}: CountDmRowOptions) {
  const tx = yield* TransactionService;

  const conversation = yield* tx
    .run(
      builder.memberChatConversation
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", toMemberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
  const unreadStep = unread ? 1 : 0;

  yield* Option.match(conversation, {
    onSome: (found) =>
      tx.mutate.memberChatConversation.update({
        id: found.id,
        unreadCount: found.unreadCount + unreadStep,
        messageCount: found.messageCount + 1,
        eventCount: found.eventCount + 1,
      }),
    onNone: () =>
      tx.mutate.memberChatConversation.insert({
        id: conversationId,
        fromMemberId,
        toMemberId,
        unreadCount: unreadStep,
        messageCount: 1,
        eventCount: 1,
        createdAt,
        updatedAt: createdAt,
      }),
  });
});

type DmRowShape =
  | { readonly kind: "system"; readonly systemData: DmSystemData }
  | { readonly kind: "moveLink"; readonly systemData: DmMoveLinkSystemData }
  | { readonly kind: "agent"; readonly systemData: DmAgentSystemData };

export type InsertDmRowOptions = DmRowShape & {
  readonly id: string;
  readonly content: ReadonlyJSONValue;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly replyToMessageId: string | null;
  readonly requestedAt: number;
  readonly conversationId: string;
  readonly reverseConversationId: string;
};

export const insertDmRow = Effect.fn("dmExtras.insertDmRow")(function* (
  options: InsertDmRowOptions,
) {
  const tx = yield* TransactionService;

  const { fromMemberId, toMemberId } = options;

  yield* lockConversationPair({ fromMemberId, toMemberId });

  const createdAt = afterLatestDirectMessage(
    options.requestedAt,
    yield* latestDirectMessageAt({ memberId: fromMemberId, partnerId: toMemberId }),
  );

  yield* tx.mutate.memberChatMessage.insert({
    id: options.id,
    content: options.content,
    mentionedOutsideMemberIds: [],
    kind: options.kind,
    callId: null,
    systemData: options.systemData,
    replyToMessageId: options.replyToMessageId,
    fromMemberId,
    toMemberId,
    createdAt,
    updatedAt: createdAt,
    uploadStaged: false,
  });
  yield* countDmRow({
    fromMemberId,
    toMemberId,
    conversationId: options.conversationId,
    createdAt,
    unread: true,
  });
  yield* countDmRow({
    fromMemberId: toMemberId,
    toMemberId: fromMemberId,
    conversationId: options.reverseConversationId,
    createdAt,
    unread: false,
  });

  return createdAt;
});
