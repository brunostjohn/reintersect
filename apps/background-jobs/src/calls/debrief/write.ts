import { CallSummarySchema } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, withAiTrace } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { CALL_DEBRIEF_JOB_ID } from "./constants";
import { draftCallDebrief } from "./draft";
import { callDebriefModel, openRouterCallDebriefGenerate } from "./model";
import { circleDebriefCall, DEBRIEF_CALL_SELECT, loadCallDebriefContext } from "./reads";
import { storeCallDebrief } from "./store";

export interface WriteCallDebriefOptions {
  readonly callId: string;
}

export const writeCallDebrief = Effect.fn("call.debrief.write")(function* ({
  callId,
}: WriteCallDebriefOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  yield* Effect.annotateCurrentSpan({ callId });

  const found = yield* db.call
    .findUnique({ where: { id: callId }, select: DEBRIEF_CALL_SELECT })
    .pipe(Effect.map((row) => Option.flatMap(Option.fromNullable(row), circleDebriefCall)));

  if (Option.isNone(found)) {
    yield* Effect.logInfo("Skipped a debrief for a missing call", { callId });

    return "missing" as const;
  }

  const call = found.value;
  const summary = yield* Schema.decodeUnknown(CallSummarySchema)(call.summary).pipe(
    Effect.map(Option.some),
    Effect.catchTag("ParseError", () => Effect.succeedNone),
  );

  if (call.processingStatus !== "ready" || Option.isNone(summary)) {
    yield* Effect.logInfo("Skipped a debrief without a ready summary", { callId });

    return "not_ready" as const;
  }

  const extrasOn = yield* memoryExtrasOn({
    job: CALL_DEBRIEF_JOB_ID,
    organizationId: call.organizationId,
    userId: call.createdBy.userId,
  });

  if (!extrasOn) return "memory_off" as const;

  const context = yield* loadCallDebriefContext({ call, summary: summary.value });
  const model = yield* callDebriefModel;
  const draft = yield* draftCallDebrief({
    context,
    generate: openRouterCallDebriefGenerate(model),
  }).pipe(
    withAiTrace({
      name: "call.debrief",
      sessionId: callId,
      distinctId: call.createdBy.userId,
      groups: { organization: call.organizationId, team: call.teamId },
      properties: { feature: "call_debrief", call_id: callId },
    }),
    withDiscordContentPrivacy([call.postId]),
  );
  const debrief = draft.status === "drafted" ? draft.validation.debrief : Option.none();

  const stored = yield* storeCallDebrief({
    callId,
    organizationId: call.organizationId,
    teamId: call.teamId,
    summaryAt: call.summaryAt,
    debrief,
    model: draft.status === "drafted" ? model : null,
  });

  yield* Effect.annotateCurrentSpan({ "call.debrief.outcome": stored });

  if (stored !== "written" || Option.isNone(debrief)) return stored;

  yield* analytics
    .forSubject({
      memberId: call.createdBy.id,
      orgId: call.organizationId,
      userId: call.createdBy.userId,
      circleId: call.teamId,
    })
    .capture("call_debrief_written", {
      $insert_id: `call-debrief-${callId}-${call.summaryAt?.getTime() ?? 0}`,
      call_id: callId,
      lede: debrief.value.lede !== null,
      annotation_count: debrief.value.annotations.length,
      carried_count: debrief.value.carried.length,
    });

  return stored;
});
