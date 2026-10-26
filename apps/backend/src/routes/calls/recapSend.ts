import type { Paid } from "#middleware/index";
import { HttpApiError } from "@effect/platform";
import {
  ACTIVITY_SETTLE_RETRY_SCHEDULE,
  CallScheduling,
  RECAP_GUEST_INVITE_WHERE,
  resolveActivityRequest,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { loadCallForMember } from "@reintersect/effect/calls";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Array, Clock, Effect, Option } from "effect";
import { CallRecapGuestNotFoundError, CallRecapNotReadyError } from "./errors";

export interface SendCallRecapToGuestsOptions {
  readonly auth: Pick<Paid, "member" | "org" | "user">;
  readonly callId: string;
  readonly inviteIds: readonly string[];
}

export const sendCallRecapToGuests = Effect.fn("calls.sendRecapToGuests")(
  function* ({ auth, callId, inviteIds }: SendCallRecapToGuestsOptions) {
    const db = yield* PrismaService;
    const scheduling = yield* CallScheduling;
    const analytics = yield* AnalyticsService;

    const { call } = yield* loadCallForMember({
      callId,
      memberId: auth.member.id,
      organizationId: auth.org.id,
    });

    yield* Effect.transposeMapOption(
      Option.fromNullable(call.teamId),
      assertCircleWritableViaPrisma,
    );

    if (
      call.processingStatus !== "ready" ||
      call.summary === null ||
      call.recapDeletedAt !== null
    ) {
      return yield* new CallRecapNotReadyError({ callId });
    }

    const requested = Array.dedupe(inviteIds);
    const found = yield* db.callInvite.count({
      where: { ...RECAP_GUEST_INVITE_WHERE, callId, id: { in: requested } },
    });

    if (found !== requested.length) return yield* new CallRecapGuestNotFoundError({ callId });

    const sentAtMs = yield* Clock.currentTimeMillis;

    yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.recap.guest_count": found });
    yield* Effect.forEach(
      requested,
      (callInviteId) =>
        scheduling.scheduleRecapEmail({
          callInviteId,
          sentBy: { memberId: auth.member.id, atMs: sentAtMs },
        }),
      { discard: true },
    );
    yield* db.callInvite.updateMany({
      where: { id: { in: requested } },
      data: { recapSentAt: new Date(sentAtMs), recapSentById: auth.member.id },
    });
    yield* resolveActivityRequest({
      subject: { kind: "call", id: callId },
      requestIdentity: `call:${callId}:recap`,
      actorId: auth.member.id,
    }).pipe(
      Effect.retry(ACTIVITY_SETTLE_RETRY_SCHEDULE),
      logAndIgnoreFailure({
        label: "Failed to settle the recap request in Activity",
        context: { callId },
      }),
    );
    yield* analytics
      .sessionFromAuth(auth, { circleId: call.teamId ?? undefined })
      .capture("call_recap_sent_to_guests", {
        call_id: callId,
        guest_count: requested.length,
        source: "manual",
      });

    return {
      invites: Array.map(requested, (id) => ({
        id,
        recapSentAt: sentAtMs,
        recapSentById: auth.member.id,
      })),
    };
  },
  Effect.catchTags({
    AddJobError: () => new HttpApiError.ServiceUnavailable(),
    GetQueueError: () => new HttpApiError.ServiceUnavailable(),
  }),
);
