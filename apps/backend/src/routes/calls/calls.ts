import { HttpApiBuilder, HttpApiError } from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import { ReintersectSearch } from "@reintersect/background-jobs/ai/tools";
import { SearchSyncSchedulerLive } from "@reintersect/background-jobs/services";
import {
  canEndCall,
  ensureParticipant,
  listChatMessages,
  loadCallForMember,
  memberIdentity,
  rotateShareToken,
} from "@reintersect/effect/calls";
import { CallAccessDeniedError } from "@reintersect/effect/errors";
import { userDisplayName } from "@reintersect/effect/utils";
import { Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { decodeCallChatBody } from "./chatBody";
import { sendAsMember } from "./chatMessages";
import { reactAsMember } from "./chatReactions";
import { callContextFor } from "./context";
import { withCallInfrastructureErrors } from "./errors";
import { dismissCallItem, reassignCallItem } from "./items";
import { callLiveFor } from "./live";
import { confirmMemberConnection } from "./memberConnection";
import { endCallAsMember } from "./memberEnd";
import { joinCallAsMember } from "./memberJoin";
import { nudgeCallMember } from "./nudge";
import { setCallOffRecord } from "./offRecord";
import { retryCallProcessing } from "./processing";
import { markCallPromiseKept } from "./promiseKept";
import { consumeCallRateLimit } from "./rateLimits";
import { deleteCallRecap } from "./recapDelete";
import { sendCallRecapToGuests } from "./recapSend";
import { callRelationshipsFor, circleRelationshipsFor } from "./relationships";

const loadCallForCurrentMember = Effect.fn("calls.loadCallForCurrentMember")(function* (
  callId: string,
) {
  const { member, org } = yield* CurrentPaid;

  return yield* loadCallForMember({ callId, memberId: member.id, organizationId: org.id });
});

const loadChatParticipant = Effect.fn("calls.loadChatParticipant")(function* (callId: string) {
  const { member, user } = yield* CurrentPaid;

  const { call } = yield* loadCallForCurrentMember(callId);
  const participant = yield* ensureParticipant({
    callId,
    identity: memberIdentity(member.id),
    displayName: userDisplayName(user),
  }).pipe(
    Effect.flatMap((found) =>
      Option.match(found, {
        onNone: () => Effect.fail(new CallAccessDeniedError({ callId, reason: "notAllowed" })),
        onSome: (row) => Effect.succeed(row),
      }),
    ),
  );

  return { call, participant };
});

const requireCallManager = Effect.fn("calls.requireCallManager")(function* (callId: string) {
  const { member } = yield* CurrentPaid;

  const loaded = yield* loadCallForCurrentMember(callId);

  if (!canEndCall({ call: loaded.call, memberId: member.id, teamRole: loaded.teamRole })) {
    return yield* new CallAccessDeniedError({ callId, reason: "notAllowed" });
  }

  return loaded.call;
});

export const CallApiLive = HttpApiBuilder.group(Api, "Calls", (handlers) =>
  handlers
    .handle(
      "joinCall",
      Effect.fn("calls.join")(function* ({ path: { callId } }) {
        const auth = yield* CurrentPaid;

        return yield* joinCallAsMember({ callId, auth });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "connectedToCall",
      Effect.fn("calls.connected")(function* ({ path: { callId }, payload: { participantSid } }) {
        const auth = yield* CurrentPaid;

        return yield* confirmMemberConnection({ callId, participantSid, auth });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "endCall",
      Effect.fn("calls.end")(function* ({ path: { callId } }) {
        const auth = yield* CurrentPaid;

        return yield* endCallAsMember({ callId, auth });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "postCallChat",
      Effect.fn("calls.chat.post")(function* ({ path: { callId }, payload: { body } }) {
        const auth = yield* CurrentPaid;

        const { call, participant } = yield* loadChatParticipant(callId);
        const chatBody = yield* decodeCallChatBody(body);

        return yield* sendAsMember({ call, participant, auth, body: chatBody });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "toggleCallChatReaction",
      Effect.fn("calls.chat.react")(function* ({
        path: { callId, messageId },
        payload: { emoji },
      }) {
        const auth = yield* CurrentPaid;

        const { call, participant } = yield* loadChatParticipant(callId);

        return yield* reactAsMember({ call, participant, auth, messageId, emoji });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "listCallChat",
      Effect.fn("calls.chat.list")(function* ({ path: { callId }, urlParams: { after } }) {
        yield* loadCallForCurrentMember(callId);

        const messages = yield* listChatMessages({ callId, after });

        return { messages };
      }, withCallInfrastructureErrors),
    )
    .handle(
      "getCallContext",
      Effect.fn("calls.context.get")(function* ({ path: { callId } }) {
        const auth = yield* CurrentPaid;

        yield* consumeCallRateLimit({ rule: "context", subject: auth.member.id });

        return yield* callContextFor({ callId, auth });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "getCallLive",
      Effect.fn("calls.live.get")(function* ({ path: { callId } }) {
        const auth = yield* CurrentPaid;

        yield* consumeCallRateLimit({ rule: "live", subject: auth.member.id });

        return yield* callLiveFor({ callId, auth }).pipe(
          Effect.catchTag("RedisError", (error) =>
            Effect.logWarning("The live call state could not be read", error).pipe(
              Effect.zipRight(new HttpApiError.ServiceUnavailable()),
            ),
          ),
        );
      }, withCallInfrastructureErrors),
    )
    .handle(
      "nudgeCallMember",
      Effect.fn("calls.nudge.post")(function* ({ path: { callId }, payload: { memberId } }) {
        const auth = yield* CurrentPaid;

        yield* consumeCallRateLimit({ rule: "nudge", subject: auth.member.id });

        return yield* nudgeCallMember({ auth, callId, memberId });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "rotateCallShareToken",
      Effect.fn("calls.shareToken.rotate")(function* ({ path: { callId } }) {
        yield* requireCallManager(callId);

        return yield* rotateShareToken(callId);
      }, withCallInfrastructureErrors),
    )
    .handle(
      "retryCallProcessing",
      Effect.fn("calls.processing.retry")(function* ({ path: { callId } }) {
        const auth = yield* CurrentPaid;

        return yield* retryCallProcessing({ callId, auth });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "getCircleCallRelationships",
      Effect.fn("calls.relationships.circle.get")(function* ({ payload: { teamId, emails } }) {
        const auth = yield* CurrentPaid;

        yield* consumeCallRateLimit({ rule: "relationships", subject: auth.member.id });

        return yield* circleRelationshipsFor({ auth, teamId, emails });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "getCallRelationships",
      Effect.fn("calls.relationships.call.get")(function* ({ path: { callId } }) {
        const auth = yield* CurrentPaid;

        yield* consumeCallRateLimit({ rule: "relationships", subject: auth.member.id });

        return yield* callRelationshipsFor({ auth, callId });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "markCallPromiseKept",
      Effect.fn("calls.promises.kept")(function* ({ path: { callId, memoryId } }) {
        const auth = yield* CurrentPaid;

        return yield* markCallPromiseKept({ auth, callId, memoryId });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "dismissCallItem",
      Effect.fn("calls.items.dismiss.handle")(function* ({ path: { callId, itemId } }) {
        const auth = yield* CurrentPaid;

        yield* consumeCallRateLimit({ rule: "items", subject: auth.member.id });

        return yield* dismissCallItem({ auth, callId, itemId });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "reassignCallItem",
      Effect.fn("calls.items.reassign.handle")(function* ({
        path: { callId, itemId },
        payload: { identity },
      }) {
        const auth = yield* CurrentPaid;

        yield* consumeCallRateLimit({ rule: "items", subject: auth.member.id });

        return yield* reassignCallItem({ auth, callId, itemId, identity });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "setCallOffRecord",
      Effect.fn("calls.offRecord.post")(function* ({ path: { callId }, payload: { offRecord } }) {
        const auth = yield* CurrentPaid;

        return yield* setCallOffRecord({ auth, callId, offRecord });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "deleteCallRecap",
      Effect.fn("calls.recap.delete.handle")(function* ({ path: { callId } }) {
        const auth = yield* CurrentPaid;

        return yield* deleteCallRecap({ auth, callId });
      }, withCallInfrastructureErrors),
    )
    .handle(
      "sendCallRecapToGuests",
      Effect.fn("calls.recap.send")(function* ({ path: { callId }, payload: { inviteIds } }) {
        const auth = yield* CurrentPaid;

        yield* consumeCallRateLimit({ rule: "recapSend", subject: auth.member.id });

        return yield* sendCallRecapToGuests({ auth, callId, inviteIds });
      }, withCallInfrastructureErrors),
    ),
).pipe(
  Layer.provide(PaidMiddlewareLive),
  Layer.provide(AgentMemory.DefaultWithoutDependencies),
  Layer.provide(ReintersectSearch.DefaultWithoutDependencies),
  Layer.provide(SearchSyncSchedulerLive),
);
