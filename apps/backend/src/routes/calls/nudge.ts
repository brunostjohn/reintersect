import type { Paid } from "#middleware/index";
import { HttpApiError } from "@effect/platform";
import { CallScheduling } from "@reintersect/background-jobs";
import { memoryEnabled } from "@reintersect/background-jobs/memory";
import {
  isPresentInCall,
  loadCallForMember,
  requireCircleScope,
  requireNudgeTarget,
  spendNudge,
} from "@reintersect/effect/calls";
import { CallAccessDeniedError, CallNudgeAlreadySentError } from "@reintersect/effect/errors";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Effect, Option } from "effect";
import { callsLiveEnabled } from "#callsLiveFlag";

type CallNudgeAuth = Pick<Paid, "member" | "org" | "user">;

export interface NudgeCallMemberOptions {
  readonly auth: CallNudgeAuth;
  readonly callId: string;
  readonly memberId: string;
}

export const nudgeCallMember = Effect.fn("calls.nudgeMember")(
  function* ({ auth, callId, memberId }: NudgeCallMemberOptions) {
    const scheduling = yield* CallScheduling;

    const { call } = yield* loadCallForMember({
      callId,
      memberId: auth.member.id,
      organizationId: auth.org.id,
    });

    const { teamId } = yield* requireCircleScope(call);

    yield* assertCircleWritableViaPrisma(teamId);

    const liveEnabled = yield* callsLiveEnabled({ org: auth.org, user: auth.user });
    const rememberingEnabled = yield* memoryEnabled({
      organizationId: auth.org.id,
      userId: auth.user.id,
    });
    const askerPresent = yield* isPresentInCall({ callId, memberId: auth.member.id });

    yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.nudge.member_id": memberId });

    if (!(liveEnabled && rememberingEnabled) || call.status !== "live" || !askerPresent) {
      return yield* new CallAccessDeniedError({ callId, reason: "notAllowed" });
    }

    yield* requireNudgeTarget({
      callId,
      memberId,
      organizationId: auth.org.id,
      teamId,
    });

    const budget = { callId, memberId };
    const sent = yield* spendNudge({
      budget,
      send: scheduling.scheduleNudge({
        callId,
        memberId,
        reason: "asked",
        entity: null,
        quote: null,
        askedByMemberId: auth.member.id,
        whileAway: false,
      }),
    });

    if (Option.isNone(sent)) return yield* new CallNudgeAlreadySentError(budget);

    return { status: "sent" as const };
  },
  Effect.catchTags({
    AddNotificationError: () => new HttpApiError.ServiceUnavailable(),
    RedisError: (error) =>
      Effect.logWarning("The call nudge budget could not be read", error).pipe(
        Effect.zipRight(new HttpApiError.ServiceUnavailable()),
      ),
  }),
);
