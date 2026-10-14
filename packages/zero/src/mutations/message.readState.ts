import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, type NotificationMuteWindow } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { type InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { hasName, isMemberFull, type SessionCtx } from "#helpers/index";
import { lockConversationPair } from "#mutations/locking";
import {
  NotificationMutePresetSchema,
  NotificationMuteUntilSchema,
  resolveNotificationMute,
} from "#mutations/notificationMute";

const DirectMessageMuteChoiceSchema = Schema.Union(
  Schema.Struct({ preset: Schema.optional(NotificationMutePresetSchema) }),
  NotificationMuteUntilSchema,
);

const assertDmPartner = Effect.fn("message.assertDmPartner.client")(function* (
  fromMemberId: string,
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  if (fromMemberId === ctx.memberId) {
    return yield* new NotAllowedException({
      message: "You cannot change read state or notifications for your own notes",
    });
  }

  yield* tx.run(isMemberFull(ctx)(builder.member).one()).pipe(Effect.andThen(Option.fromNullable));
  yield* tx
    .run(
      builder.member
        .where("id", "=", fromMemberId)
        .where("organizationId", "=", ctx.orgId)
        .where("deactivated", "=", false)
        .whereExists("user", hasName)
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));
});

const findInboundConversation = Effect.fn("message.findInboundConversation.client")(function* (
  fromMemberId: string,
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(
      builder.memberChatConversation
        .where("fromMemberId", "=", fromMemberId)
        .where("toMemberId", "=", ctx.memberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
});

type InboundConversationStamp = { markedUnreadAt: number } | NotificationMuteWindow;

interface StampInboundConversationOptions {
  fromMemberId: string;
  conversationId: string;
  ctx: SessionCtx;
  stamp: (now: number) => Effect.Effect<InboundConversationStamp, InvalidArgumentException>;
}

const stampInboundConversation = Effect.fn("message.stampInboundConversation.client")(function* ({
  fromMemberId,
  conversationId,
  ctx,
  stamp,
}: StampInboundConversationOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  yield* assertDmPartner(fromMemberId, ctx);

  const fields = yield* stamp(now);

  yield* lockConversationPair({ fromMemberId, toMemberId: ctx.memberId });

  const existing = yield* findInboundConversation(fromMemberId, ctx);

  yield* Option.match(existing, {
    onSome: ({ id }) => tx.mutate.memberChatConversation.update({ id, ...fields }),
    onNone: () =>
      tx.mutate.memberChatConversation.insert({
        id: conversationId,
        fromMemberId,
        toMemberId: ctx.memberId,
        unreadCount: 0,
        messageCount: 0,
        eventCount: 0,
        createdAt: now,
        updatedAt: now,
        ...fields,
      }),
  });
});

export const messageReadStateClientMutators = {
  markUnread: defineEffectMutator(
    Schema.Struct({
      fromMemberId: Schema.String,
      conversationId: Cuid2Schema,
    }),
    Effect.fn("message.markUnread.client")(function* ({
      args: { fromMemberId, conversationId },
      ctx,
    }) {
      yield* stampInboundConversation({
        fromMemberId,
        conversationId,
        ctx,
        stamp: (now) => Effect.succeed({ markedUnreadAt: now }),
      });
    }),
  ),
  mute: defineEffectMutator(
    Schema.Struct({
      fromMemberId: Schema.String,
      conversationId: Cuid2Schema,
    }).pipe(Schema.extend(DirectMessageMuteChoiceSchema)),
    Effect.fn("message.mute.client")(function* ({
      args: { fromMemberId, conversationId, ...choice },
      ctx,
    }) {
      yield* stampInboundConversation({
        fromMemberId,
        conversationId,
        ctx,
        stamp: (now) =>
          resolveNotificationMute({
            choice: choice.preset === "custom" ? choice : { preset: choice.preset ?? "indefinite" },
            now,
          }),
      });
    }),
  ),
  unmute: defineEffectMutator(
    Schema.Struct({
      fromMemberId: Schema.String,
    }),
    Effect.fn("message.unmute.client")(function* ({ args: { fromMemberId }, ctx }) {
      const tx = yield* TransactionService;

      yield* assertDmPartner(fromMemberId, ctx);
      yield* lockConversationPair({ fromMemberId, toMemberId: ctx.memberId });

      const existing = yield* findInboundConversation(fromMemberId, ctx);

      yield* Effect.transposeMapOption(existing, ({ id }) =>
        tx.mutate.memberChatConversation.update({
          id,
          notificationsMutedAt: null,
          notificationsMutedUntil: null,
        }),
      );
    }),
  ),
};
