import type { CallChatReactionEmoji } from "@reintersect/effect/schema";
import type { Paid } from "#middleware/index";
import {
  type CallChatMessageView,
  listChatMessages,
  postChatMessage,
  toggleCallChatReaction,
} from "@reintersect/effect/calls";
import { CallChatMessageInvalidError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { getQuoteNodes } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Schema } from "effect";
import { decodeCallChatBody } from "./chatBody";
import { requireCallReactionKey } from "./chatReactions";
import { loadConnectedParticipant } from "./connectedAccess";

type PeerChatAuth = Pick<Paid, "member" | "org" | "user" | "session">;

export interface ListChatAsPeerOptions {
  readonly mirrorId: string;
  readonly auth: PeerChatAuth;
  readonly after?: string;
}

export const listChatAsPeer = Effect.fn("calls.listChatAsPeer")(function* ({
  mirrorId,
  auth,
  after,
}: ListChatAsPeerOptions) {
  const { call } = yield* loadConnectedParticipant({ mirrorId, auth });

  if (call.status !== "live") return { messages: Array.empty<CallChatMessageView>() };

  const messages = yield* listChatMessages({ callId: call.id, after });

  return { messages };
});

const refuseQuotes = Effect.fn("calls.refusePeerChatQuotes")(function* (body: string) {
  const document = yield* Schema.decodeUnknown(Schema.parseJson(JsonContentSchema))(body).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new CallChatMessageInvalidError({ reason: "invalid" })),
    ),
  );

  if (Array.isNonEmptyReadonlyArray(getQuoteNodes(document))) {
    return yield* new CallChatMessageInvalidError({ reason: "quote" });
  }
});

export interface SendAsPeerOptions {
  readonly mirrorId: string;
  readonly auth: PeerChatAuth;
  readonly body: string;
}

export const sendAsPeer = Effect.fn("calls.sendAsPeer")(function* ({
  mirrorId,
  auth,
  body,
}: SendAsPeerOptions) {
  const analytics = yield* AnalyticsService;

  const { call, mirror, participant } = yield* loadConnectedParticipant({ mirrorId, auth });
  const chatBody = yield* decodeCallChatBody(body);

  yield* refuseQuotes(chatBody);

  const message = yield* postChatMessage({ call, participant, body: chatBody });

  yield* analytics
    .sessionFromAuth(auth, { circleId: mirror.teamId })
    .capture("call_chat_message_sent", {
      call_id: call.id,
      participant_kind: "external",
      custom_emoji_count: message.customEmoji.length,
    });

  return message;
});

export interface ReactAsPeerOptions {
  readonly mirrorId: string;
  readonly auth: PeerChatAuth;
  readonly messageId: string;
  readonly emoji: CallChatReactionEmoji;
}

export const reactAsPeer = Effect.fn("calls.reactAsPeer")(function* ({
  mirrorId,
  auth,
  messageId,
  emoji,
}: ReactAsPeerOptions) {
  const analytics = yield* AnalyticsService;

  const { call, mirror, participant } = yield* loadConnectedParticipant({ mirrorId, auth });
  const { kind, customEmoji } = yield* requireCallReactionKey({ call, messageId, emoji });
  const { action, reactions } = yield* toggleCallChatReaction({
    call,
    participant,
    messageId,
    emoji,
    customEmoji,
  });

  yield* analytics.sessionFromAuth(auth, { circleId: mirror.teamId }).capture("call_chat_reacted", {
    call_id: call.id,
    participant_kind: "external",
    action,
    emoji_kind: kind,
  });

  return reactions;
});
