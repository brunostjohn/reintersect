import type { Paid } from "#middleware/index";
import { resolveMemberCounterpartNudges } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { loadCallForMember, requireCircleScope } from "@reintersect/effect/calls";
import { AnalyticsService } from "@reintersect/effect/services";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Effect } from "effect";
import { CallPromiseNotFoundError } from "./errors";
import { counterpartPromiseWhere } from "./promiseKept";

export interface MarkCallPromiseNudgedOptions {
  readonly auth: Pick<Paid, "member" | "org" | "user">;
  readonly callId: string;
  readonly memoryId: string;
}

export const markCallPromiseNudged = Effect.fn("calls.markPromiseNudged")(function* ({
  auth,
  callId,
  memoryId,
}: MarkCallPromiseNudgedOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  const { teamId } = yield* requireCircleScope(call);

  yield* assertCircleWritableViaPrisma(teamId);

  const promise = yield* db.agentMemory.findFirst({
    where: counterpartPromiseWhere({ memoryId, organizationId: auth.org.id, teamId }),
    select: { id: true },
  });

  if (promise === null) return yield* new CallPromiseNotFoundError({ callId, memoryId });

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.promise.memory_id": memoryId });

  const settled = yield* resolveMemberCounterpartNudges({ memoryId, memberId: auth.member.id });

  if (settled === 0) return;

  yield* analytics
    .sessionFromAuth(auth, { circleId: teamId })
    .capture("counterpart_promise_nudged", { call_id: callId });
});
