import { PrismaService } from "@reintersect/database";
import {
  loadMemberSubject,
  markRecapOpened,
  requireRow,
  verifyRecapToken,
} from "@reintersect/effect/calls";
import { CallRecapUnavailableError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

const notReady = () => new CallRecapUnavailableError({ reason: "notReady" });

export interface RecordCallRecapOpenOptions {
  readonly token: string;
  readonly nowMs: number;
}

export const recordCallRecapOpen = Effect.fn("calls.recap.recordOpen")(function* ({
  token,
  nowMs,
}: RecordCallRecapOpenOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const recipient = yield* verifyRecapToken({ token, nowMs });
  const counted =
    recipient.source === "share" ||
    (yield* markRecapOpened({ inviteId: recipient.inviteId, nowMs }));

  if (!counted) return;

  const call = yield* db.call
    .findUnique({ where: { id: recipient.callId }, select: { teamId: true, createdById: true } })
    .pipe(requireRow(notReady));
  const subject = yield* loadMemberSubject({
    memberId: (recipient.source === "share" ? recipient.sharedById : null) ?? call.createdById,
    circleId: call.teamId ?? undefined,
  });

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics
        .forSubject(resolved)
        .capture("call_recap_opened", { call_id: recipient.callId, source: recipient.source }),
  });
});
