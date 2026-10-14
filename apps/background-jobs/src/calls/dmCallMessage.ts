import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { dmCallCalleeOf } from "@reintersect/effect/calls";
import { type DmCallPhase, insertDmCallMessage } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Effect, Option } from "effect";

export interface WriteDmCallPhaseOptions {
  readonly callId: string;
  readonly phase: DmCallPhase;
}

export const writeDmCallPhase = Effect.fn("calls.dm.writePhase")(function* ({
  callId,
  phase,
}: WriteDmCallPhaseOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.dm_phase": phase });

  const call = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      organizationId: true,
      createdById: true,
      dmMemberAId: true,
      dmMemberBId: true,
      createdBy: { select: { userId: true } },
    },
  });
  const pair = Option.flatMap(Option.fromNullable(call), (found) =>
    Option.map(dmCallCalleeOf(found), (calleeId) => ({ call: found, calleeId })),
  );

  yield* Effect.transposeMapOption(pair, ({ call: found, calleeId }) =>
    zero.runMutator(insertDmCallMessage, {
      args: {
        id: createId(),
        callId,
        fromMemberId: found.createdById,
        toMemberId: calleeId,
        phase,
        conversationId: createId(),
        reverseConversationId: createId(),
      },
      ctx: {
        memberId: found.createdById,
        orgId: found.organizationId,
        userId: found.createdBy.userId,
      },
    }),
  );
});
