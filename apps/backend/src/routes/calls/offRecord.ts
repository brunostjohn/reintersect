import type { Paid } from "#middleware/index";
import { PrismaService } from "@reintersect/database";
import {
  canEndCall,
  isPresentInCall,
  loadCallForMember,
  lockCallForUpdate,
} from "@reintersect/effect/calls";
import { CallAccessDeniedError, CallOffRecordRefusedError } from "@reintersect/effect/errors";
import { CALL_RECORD_TOPIC, type CallRecordWire } from "@reintersect/effect/schema";
import { AnalyticsService, LiveKit } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { Clock, Effect } from "effect";

type CallOffRecordAuth = Pick<Paid, "member" | "org" | "user">;

interface ToggleOffRecordOptions {
  readonly callId: string;
  readonly memberId: string;
  readonly offRecord: boolean;
  readonly now: Date;
}

const toggleOffRecord = Effect.fn("calls.offRecord.toggle")(function* ({
  callId,
  memberId,
  offRecord,
  now,
}: ToggleOffRecordOptions) {
  const db = yield* PrismaService;

  const call = yield* lockCallForUpdate(callId);

  if (call.status !== "live") {
    return yield* new CallOffRecordRefusedError({ callId, reason: "notLive" });
  }
  if (offRecord === (call.offRecordSince !== null)) {
    return { since: call.offRecordSince, changed: false };
  }

  yield* db.call.update({
    where: { id: callId },
    data: { offRecordSince: offRecord ? now : null },
  });
  yield* offRecord
    ? db.callOffRecordPeriod.create({ data: { callId, startedAt: now, startedById: memberId } })
    : db.callOffRecordPeriod.updateMany({
        where: { callId, endedAt: null },
        data: { endedAt: now, endedById: memberId },
      });

  return { since: offRecord ? now : null, changed: true };
});

export interface SetCallOffRecordOptions {
  readonly auth: CallOffRecordAuth;
  readonly callId: string;
  readonly offRecord: boolean;
}

export const setCallOffRecord = Effect.fn("calls.offRecord.set")(function* ({
  auth,
  callId,
  offRecord,
}: SetCallOffRecordOptions) {
  const db = yield* PrismaService;
  const liveKit = yield* LiveKit;
  const analytics = yield* AnalyticsService;

  const { call, teamRole } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.off_record": offRecord });

  if (!canEndCall({ call, memberId: auth.member.id, teamRole })) {
    return yield* new CallAccessDeniedError({ callId, reason: "notAllowed" });
  }
  if (call.status !== "live") {
    return yield* new CallOffRecordRefusedError({ callId, reason: "notLive" });
  }
  if (!(yield* isPresentInCall({ callId, memberId: auth.member.id }))) {
    return yield* new CallOffRecordRefusedError({ callId, reason: "notPresent" });
  }

  const now = new Date(yield* Clock.currentTimeMillis);
  const toggled = yield* db.$transaction(
    toggleOffRecord({ callId, memberId: auth.member.id, offRecord, now }),
  );
  const since = toggled.since?.getTime() ?? null;
  const payload: CallRecordWire = {
    offRecord: since !== null,
    since,
    byName: userDisplayName(auth.user),
  };

  yield* liveKit.sendData({ room: call.roomName, topic: CALL_RECORD_TOPIC, payload }).pipe(
    Effect.catchTag("LiveKitError", (error) =>
      Effect.logWarning("Telling the room the call went off the record failed", {
        callId,
        code: error.code,
      }),
    ),
  );
  yield* Effect.when(
    analytics
      .sessionFromAuth(auth, { circleId: call.teamId ?? undefined })
      .capture("call_off_record_toggled", { call_id: callId, on: offRecord }),
    () => toggled.changed,
  );

  return { offRecordSince: since };
});
