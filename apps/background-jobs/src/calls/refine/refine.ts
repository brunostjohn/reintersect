import { PrismaService } from "@reintersect/database";
import { AnalyticsService, isTransientVoiceServiceError } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { makeSpeakerCandidates } from "#calls/live/speakerCandidates";
import { discardRoomBuffer, readBufferedTracks } from "./buffer.ts";
import { refineTrack } from "./track.ts";

interface ReportSpeakersOptions {
  readonly call: {
    readonly id: string;
    readonly organizationId: string;
    readonly teamId: string | null;
    readonly processingAttempt: number;
    readonly createdBy: { readonly id: string; readonly userId: string };
  };
  readonly merged: number;
}

const reportSpeakersResolved = Effect.fn("calls.refine.reportSpeakers")(function* ({
  call,
  merged,
}: ReportSpeakersOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const voices = yield* db.callParticipant.findMany({
    where: { callId: call.id, kind: "voice" },
    select: { voiceResolution: true },
  });
  const counted = (...resolutions: ReadonlyArray<string>) =>
    Array.filter(voices, ({ voiceResolution }) =>
      Array.contains(resolutions, voiceResolution ?? "pending"),
    ).length;

  yield* analytics
    .forSubject({
      memberId: call.createdBy.id,
      orgId: call.organizationId,
      userId: call.createdBy.userId,
      circleId: call.teamId ?? undefined,
    })
    .capture("call_speakers_resolved", {
      $insert_id: `call-speakers-resolved-${call.id}-${call.processingAttempt}`,
      call_id: call.id,
      voices: voices.length,
      auto: counted("auto"),
      confirmed: counted("confirmed", "labeled"),
      unknown: counted("pending", "unknown"),
      merged,
    });
});

export const refineCallSpeakers = Effect.fn("calls.refine")(function* (callId: string) {
  const db = yield* PrismaService;

  const found = yield* db.call
    .findUnique({
      where: { id: callId },
      select: {
        id: true,
        organizationId: true,
        teamId: true,
        transcriptVersion: true,
        processingAttempt: true,
        createdBy: { select: { id: true, userId: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return;

  const call = found.value;
  const tracks = yield* readBufferedTracks(callId);

  if (!Array.isNonEmptyReadonlyArray(tracks)) return;

  const candidates = yield* makeSpeakerCandidates({
    callId,
    organizationId: call.organizationId,
    teamId: Option.fromNullable(call.teamId),
  });
  const merges = yield* Effect.forEach(tracks, (track) =>
    refineTrack({ call, track, candidates }).pipe(
      Effect.catchTag("VoiceServiceError", (error) =>
        Effect.if(isTransientVoiceServiceError(error), {
          onTrue: () => Effect.fail(error),
          onFalse: () =>
            Effect.logWarning("Couldn't refine a room track; it keeps its live voices", {
              callId,
              trackSid: track.trackSid,
              reason: error.reason,
            }).pipe(Effect.as(0)),
        }),
      ),
    ),
  );

  yield* discardRoomBuffer(callId);
  yield* db.call.update({ where: { id: callId }, data: { speakerRevision: { increment: 1 } } });
  yield* reportSpeakersResolved({
    call,
    merged: Array.reduce(merges, 0, (total, count) => total + count),
  });
});
