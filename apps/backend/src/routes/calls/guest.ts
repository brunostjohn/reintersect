import { HttpApiBuilder } from "@effect/platform";
import {
  enterCallAsGuest,
  guestState,
  listChatMessages,
  loadPresentPeople,
} from "@reintersect/effect/calls";
import { Clock, Effect } from "effect";
import { Api } from "#api";
import { decodeCallChatBody } from "./chatBody";
import { sendAsGuest } from "./chatMessages";
import { reactAsGuest } from "./chatReactions";
import { withCallInfrastructureErrors } from "./errors";
import { authenticateGuestRequest } from "./guestAuth";
import { assertGuestEntryWritable, joinCallAsGuest } from "./guestJoin";
import { linkGuestPerson } from "./guestPerson";
import { loadCallLinkInfo } from "./linkInfo";
import { clientAddress, consumeCallRateLimit } from "./rateLimits";

export const CallGuestApiLive = HttpApiBuilder.group(Api, "CallGuest", (handlers) =>
  handlers
    .handle(
      "getCallLinkInfo",
      Effect.fn("calls.guest.linkInfo")(function* ({ path: { shareToken } }) {
        const address = yield* clientAddress;

        yield* consumeCallRateLimit({ rule: "linkInfo", subject: address });

        return yield* loadCallLinkInfo(shareToken);
      }, withCallInfrastructureErrors),
    )
    .handle(
      "enterCall",
      Effect.fn("calls.guest.enter")(function* ({
        payload: { shareToken, inviteToken, name, email },
      }) {
        const address = yield* clientAddress;

        yield* consumeCallRateLimit({ rule: "enter", subject: address });
        yield* assertGuestEntryWritable({ shareToken, inviteToken });

        const nowMs = yield* Clock.currentTimeMillis;
        const entered = yield* enterCallAsGuest({
          shareToken,
          inviteToken,
          name,
          email,
          nowMs,
        });

        yield* linkGuestPerson(entered);

        return {
          participantId: entered.participant.id,
          credential: entered.credential,
          callId: entered.call.id,
        };
      }, withCallInfrastructureErrors),
    )
    .handle(
      "getCallGuestState",
      Effect.fn("calls.guest.state")(function* () {
        const { call } = yield* authenticateGuestRequest("state");

        const nowMs = yield* Clock.currentTimeMillis;
        const present = yield* loadPresentPeople(call.id);

        return {
          status: guestState({ call, nowMs }),
          scheduledFor: call.scheduledFor?.getTime() ?? null,
          presentCount: call.presentCount,
          present,
        };
      }, withCallInfrastructureErrors),
    )
    .handle(
      "joinCallAsGuest",
      Effect.fn("calls.guest.join")(function* () {
        const { call, participant } = yield* authenticateGuestRequest("join");

        return yield* joinCallAsGuest({ call, participant });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "postCallGuestChat",
      Effect.fn("calls.guest.chat.post")(function* ({ payload: { body } }) {
        const { call, participant } = yield* authenticateGuestRequest("chat");

        const chatBody = yield* decodeCallChatBody(body);

        return yield* sendAsGuest({ call, participant, body: chatBody });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "toggleCallGuestChatReaction",
      Effect.fn("calls.guest.chat.react")(function* ({ path: { messageId }, payload: { emoji } }) {
        const { call, participant } = yield* authenticateGuestRequest("chat");

        return yield* reactAsGuest({ call, participant, messageId, emoji });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "listCallGuestChat",
      Effect.fn("calls.guest.chat.list")(function* ({ urlParams: { after } }) {
        const { call } = yield* authenticateGuestRequest("state");

        const messages = yield* listChatMessages({ callId: call.id, after });

        return { messages };
      }, withCallInfrastructureErrors),
    ),
);
