import type { Call, CallParticipant } from "@reintersect/database/generatedClient";
import type { CallChatBody } from "@reintersect/effect/calls";
import type { Paid } from "#middleware/index";
import {
  loadMemberSubject,
  postChatMessage,
  postGuestChatMessage,
  requireGuestChatOpen,
} from "@reintersect/effect/calls";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { captureCallQuotesPosted } from "#mutations/server/callQuoteValidation";
import { validateCallChatQuotes } from "./chatBody";

interface SendOptions {
  readonly call: Call;
  readonly participant: CallParticipant;
  readonly body: CallChatBody;
}

export interface SendAsMemberOptions extends SendOptions {
  readonly auth: Pick<Paid, "member" | "org" | "user" | "session">;
}

export const sendAsMember = Effect.fn("calls.sendAsMember")(function* ({
  auth,
  ...options
}: SendAsMemberOptions) {
  const analytics = yield* AnalyticsService;

  const callQuotes = yield* validateCallChatQuotes({ body: options.body, callId: options.call.id });
  const message = yield* postChatMessage(options);
  const session = analytics.sessionFromAuth(auth, { circleId: options.call.teamId ?? undefined });

  yield* session.capture("call_chat_message_sent", {
    call_id: options.call.id,
    participant_kind: "member",
    custom_emoji_count: message.customEmoji.length,
  });
  yield* captureCallQuotesPosted({
    session,
    messageId: message.id,
    destination: "chat",
    participantKind: "member",
    callQuotes,
  });

  return message;
});

export const sendAsGuest = Effect.fn("calls.sendAsGuest")(function* (options: SendOptions) {
  const analytics = yield* AnalyticsService;

  const nowMs = yield* Clock.currentTimeMillis;

  yield* requireGuestChatOpen({ ...options, nowMs });

  const callQuotes = yield* validateCallChatQuotes({ body: options.body, callId: options.call.id });
  const message = yield* postGuestChatMessage({ ...options, nowMs });
  const subject = yield* loadMemberSubject({
    memberId: options.call.createdById,
    circleId: options.call.teamId ?? undefined,
  });

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) => {
      const session = analytics.forSubject(resolved);

      return Effect.zipRight(
        session.capture("call_chat_message_sent", {
          call_id: options.call.id,
          participant_kind: "guest",
          custom_emoji_count: message.customEmoji.length,
        }),
        captureCallQuotesPosted({
          session,
          messageId: message.id,
          destination: "chat",
          participantKind: "guest",
          callQuotes,
        }),
      );
    },
  });

  return message;
});
