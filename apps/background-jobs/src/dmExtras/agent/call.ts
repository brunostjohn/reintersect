import type { StagedCall } from "#circleAgent/callTypes";
import type { AgentWriteMember } from "#circleAgent/writeTypes";
import { createId } from "@paralleldrive/cuid2";
import { generateShareToken } from "@reintersect/effect/calls";
import { scheduleDmCall } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Effect } from "effect";
import { DmExtrasScheduling } from "#dmExtras/scheduling";

export type DmPlannedCall = Pick<
  StagedCall,
  "callId" | "title" | "scheduledFor" | "durationMinutes" | "timeZone"
>;

export interface PlanDmCallOptions {
  readonly member: AgentWriteMember;
  readonly partnerMemberId: string;
  readonly call: DmPlannedCall;
}

export const planDmCall = Effect.fn("dmExtras.agent.planCall")(function* ({
  member,
  partnerMemberId,
  call,
}: PlanDmCallOptions) {
  const zero = yield* ServerZero;
  const scheduling = yield* DmExtrasScheduling;

  const shareToken = yield* generateShareToken;

  yield* Effect.annotateCurrentSpan({ "call.id": call.callId });
  yield* zero.runMutator(scheduleDmCall, {
    args: {
      callId: call.callId,
      partnerMemberId,
      callerParticipantId: createId(),
      partnerParticipantId: createId(),
      messageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
      shareToken,
      scheduledFor: call.scheduledFor,
      durationMinutes: call.durationMinutes,
      timeZone: call.timeZone,
      ...(call.title === null ? {} : { title: call.title }),
    },
    ctx: member,
  });
  yield* scheduling.callReminder({ callId: call.callId, scheduledForMs: call.scheduledFor });
});
