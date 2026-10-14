import type { Call, CallParticipant } from "@reintersect/database/generatedClient";
import type { CallChatCustomEmoji, CallChatReactionEmoji } from "@reintersect/effect/schema";
import type { Paid } from "#middleware/index";
import { PrismaService } from "@reintersect/database";
import {
  CALL_CHAT_CUSTOM_EMOJI_SELECT,
  loadMemberSubject,
  toCallChatCustomEmoji,
  toggleCallChatReaction,
  toggleGuestCallChatReaction,
} from "@reintersect/effect/calls";
import { CallChatReactionInvalidError } from "@reintersect/effect/errors";
import { decodeReactionKey, reactionEmojiKind } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option } from "effect";

interface RequireCallReactionKeyOptions {
  readonly call: Pick<Call, "id" | "organizationId">;
  readonly messageId: string;
  readonly emoji: CallChatReactionEmoji;
}

export const requireCallReactionKey = Effect.fn("calls.requireCallReactionKey")(function* ({
  call,
  messageId,
  emoji,
}: RequireCallReactionKeyOptions) {
  const db = yield* PrismaService;

  const key = decodeReactionKey(emoji);
  const customEmoji = yield* Match.value(key).pipe(
    Match.tag("unicode", () => Effect.succeed(Array.empty<CallChatCustomEmoji>())),
    Match.tag("custom", ({ customEmojiId }) =>
      db.callChatReaction
        .findFirst({ where: { callId: call.id, messageId, emoji }, select: { id: true } })
        .pipe(
          Effect.flatMap((onMessage) =>
            db.customEmoji.findFirst({
              where: {
                id: customEmojiId,
                organizationId: call.organizationId,
                deletedAt: onMessage === null ? null : undefined,
              },
              select: CALL_CHAT_CUSTOM_EMOJI_SELECT,
            }),
          ),
          Effect.map(Option.fromNullable),
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.fail(new CallChatReactionInvalidError({ callId: call.id })),
              onSome: (row) => Effect.succeed([toCallChatCustomEmoji(row)]),
            }),
          ),
        ),
    ),
    Match.exhaustive,
  );

  return { kind: reactionEmojiKind(key), customEmoji };
});

interface ReactOptions {
  readonly call: Call;
  readonly participant: CallParticipant;
  readonly messageId: string;
  readonly emoji: CallChatReactionEmoji;
}

export interface ReactAsMemberOptions extends ReactOptions {
  readonly auth: Pick<Paid, "member" | "org" | "user" | "session">;
}

export const reactAsMember = Effect.fn("calls.reactAsMember")(function* ({
  auth,
  ...options
}: ReactAsMemberOptions) {
  const analytics = yield* AnalyticsService;

  const { kind, customEmoji } = yield* requireCallReactionKey(options);
  const { action, reactions } = yield* toggleCallChatReaction({ ...options, customEmoji });

  yield* analytics
    .sessionFromAuth(auth, { circleId: options.call.teamId ?? undefined })
    .capture("call_chat_reacted", {
      call_id: options.call.id,
      participant_kind: "member",
      action,
      emoji_kind: kind,
    });

  return reactions;
});

export const reactAsGuest = Effect.fn("calls.reactAsGuest")(function* (options: ReactOptions) {
  const analytics = yield* AnalyticsService;

  const { kind, customEmoji } = yield* requireCallReactionKey(options);
  const nowMs = yield* Clock.currentTimeMillis;
  const { action, reactions } = yield* toggleGuestCallChatReaction({
    ...options,
    customEmoji,
    nowMs,
  });
  const subject = yield* loadMemberSubject({
    memberId: options.call.createdById,
    circleId: options.call.teamId ?? undefined,
  });

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics.forSubject(resolved).capture("call_chat_reacted", {
        call_id: options.call.id,
        participant_kind: "guest",
        action,
        emoji_kind: kind,
      }),
  });

  return reactions;
});
