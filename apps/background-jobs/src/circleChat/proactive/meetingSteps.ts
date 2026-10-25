import type { CallSummary } from "@reintersect/calls";
import type { Prisma } from "@reintersect/database";
import { CALL_SUMMARY_REINTERSECT_OWNER, CallSummarySchema } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Either, Option, pipe, Schema } from "effect";
import { openCircle } from "#circleChat/place/circle";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  type FollowUpMeetingStepsPayload,
  type MeetingStepsStage,
  MeetingStepsStageSchema,
} from "#jobDefinitions/followUpMeetingSteps";
import { loadCalibration } from "./calibration.ts";
import { detectAndSchedule, detectionLabel } from "./detect.ts";
import { detectionKeyPrefix } from "./detectionLog.ts";
import { isProactiveLevel } from "./levels.ts";
import { meetingStepsEvidence } from "./meetingStepsBrief.ts";
import { ensureMeetingStepsNote } from "./meetingStepsNote.ts";
import { circleAgentProactiveEnabled } from "./spend.ts";

export const MEETING_UNOWNED_STEP_DELAY = Duration.hours(3);

const MEETING_STEPS_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

const MEETING_TITLE_MAX = 80;

const MEETING_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  postId: true,
  title: true,
  summary: true,
  summaryAt: true,
  endedAt: true,
  processingStatus: true,
} satisfies Prisma.CallSelect;

const loadMeeting = Effect.fn("circleChat.proactive.meetingSteps.load")(function* (callId: string) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUnique({ where: { id: callId }, select: MEETING_SELECT });

  return pipe(
    Option.fromNullable(call),
    Option.filter(({ processingStatus }) => processingStatus === "ready"),
    Option.flatMap((row) =>
      Option.map(
        Option.all({
          teamId: Option.fromNullable(row.teamId),
          postId: Option.fromNullable(row.postId),
          summaryAt: Option.fromNullable(row.summaryAt),
          summary: Schema.decodeUnknownOption(CallSummarySchema)(row.summary),
        }),
        (found) => ({
          ...found,
          organizationId: row.organizationId,
          endedAt: Option.getOrElse(Option.fromNullable(row.endedAt), () => found.summaryAt),
          title: (row.title ?? found.summary.headline).slice(0, MEETING_TITLE_MAX),
        }),
      ),
    ),
  );
});

const stepsFor = (stage: MeetingStepsStage, summary: CallSummary) =>
  Array.filter(summary.nextSteps, ({ owner }) =>
    stage === "reintersect" ? owner === CALL_SUMMARY_REINTERSECT_OWNER : owner === null,
  );

interface FollowUpScheduledSinceOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly since: Date;
}

const followUpScheduledSince = Effect.fn("circleChat.proactive.meetingSteps.scheduled")(function* ({
  teamId,
  postId,
  since,
}: FollowUpScheduledSinceOptions) {
  const db = yield* PrismaService;

  const row = yield* db.circleTaskLog.findFirst({
    where: {
      teamId,
      task: "ambient",
      postIds: { has: postId },
      requestKey: { startsWith: detectionKeyPrefix({ lane: "sweep", act: "follow_up", postId }) },
      outcome: "applied",
      createdAt: { gte: since },
    },
    select: { id: true },
  });

  return row !== null;
});

export const followUpMeetingSteps = Effect.fn("circleChat.proactive.meetingSteps")(function* ({
  callId,
  stage,
}: FollowUpMeetingStepsPayload) {
  const enabled = yield* circleAgentProactiveEnabled;

  if (!enabled) return "disabled";

  const loaded = yield* loadMeeting(callId);

  if (Option.isNone(loaded)) return "no_recap";

  const meeting = loaded.value;
  const steps = stepsFor(stage, meeting.summary);

  if (!Array.isNonEmptyReadonlyArray(steps)) return "no_steps";

  const opened = yield* openCircle(meeting.teamId, { work: "local" });

  if (Either.isLeft(opened)) return "circle_closed";

  const scope = opened.right;
  const nowMs = yield* Clock.currentTimeMillis;
  const calibration = yield* loadCalibration({ teamId: scope.teamId, nowMs });

  if (!isProactiveLevel(calibration.effectiveLevel(scope.level))) return "mentions";

  const note = yield* ensureMeetingStepsNote({
    callId,
    organizationId: meeting.organizationId,
    teamId: scope.teamId,
    postId: meeting.postId,
    stage,
    title: meeting.title,
    steps,
    nowMs,
  });

  if (Option.isNone(note)) return "notepad_full";
  if (note.value.status !== "active") return "note_done";

  const scheduled = yield* followUpScheduledSince({
    teamId: scope.teamId,
    postId: meeting.postId,
    since: note.value.createdAt,
  });

  if (scheduled) return "detected";

  const evidence = yield* meetingStepsEvidence({
    teamId: scope.teamId,
    postId: meeting.postId,
    endedAt: meeting.endedAt,
  });
  const result = yield* detectAndSchedule({
    lane: "sweep",
    scope,
    postId: meeting.postId,
    anchorMessageId: Option.none(),
    act: "follow_up",
    connectionMemberId: Option.none(),
    evidence,
  });

  return detectionLabel(result);
});

const STAGE_DELAYS: Record<MeetingStepsStage, Duration.Duration> = {
  reintersect: Duration.zero,
  unowned: MEETING_UNOWNED_STEP_DELAY,
};

export interface ScheduleMeetingStepsOptions {
  readonly callId: string;
  readonly revision: string;
  readonly summary: CallSummary;
}

export const scheduleMeetingSteps = Effect.fn("circleChat.proactive.meetingSteps.schedule")(
  function* ({ callId, revision, summary }: ScheduleMeetingStepsOptions) {
    const schedule = yield* Effect.serviceOption(BackgroundJobs);

    const stages = Array.filter(MeetingStepsStageSchema.literals, (stage) =>
      Array.isNonEmptyReadonlyArray(stepsFor(stage, summary)),
    );

    yield* Effect.transposeMapOption(schedule, (enqueue) =>
      Effect.forEach(
        stages,
        (stage) =>
          enqueue("follow-up-meeting-steps", {
            payload: { callId, stage },
            idempotencyKey: `${callId}-${stage}-${revision}`,
            delay: Duration.toMillis(STAGE_DELAYS[stage]),
            ...MEETING_STEPS_JOB_OPTIONS,
          }),
        { discard: true },
      ),
    );
  },
);
