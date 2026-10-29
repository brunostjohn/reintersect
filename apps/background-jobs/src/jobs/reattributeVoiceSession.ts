import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { reattributeCall } from "#calls/reattribute";
import {
  ReattributeVoiceSessionDefinition,
  type ReattributeVoiceSessionPayload,
} from "#jobDefinitions/reattributeVoiceSession";
import { implementJob } from "#lib/jobs/index";
import { relabelCitingStories } from "#stories/voice/notify";
import { reattributeVoiceMemo } from "#voiceMemos/reattribute";

export const reattributeVoiceSession = Effect.fn("voice.reattributeSession")(function* ({
  kind,
  id,
  speakerRevision,
}: typeof ReattributeVoiceSessionPayload.Type) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "voice.session_kind": kind,
    "voice.session_id": id,
    "voice.speaker_revision": speakerRevision,
  });

  const lookup =
    kind === "call"
      ? db.call.findUnique({ where: { id }, select: { speakerRevision: true } })
      : db.voiceMemo.findUnique({ where: { id }, select: { speakerRevision: true } });
  const session = Option.fromNullable(yield* lookup);

  if (Option.isNone(session)) {
    return yield* Effect.logInfo("Skipped re-attributing a voice session that no longer exists", {
      kind,
      id,
    });
  }

  if (session.value.speakerRevision > speakerRevision) {
    return yield* Effect.logInfo("Skipped a re-attribution a newer label superseded", {
      kind,
      id,
      speakerRevision,
      currentSpeakerRevision: session.value.speakerRevision,
    });
  }

  yield* kind === "call"
    ? reattributeCall({ callId: id, speakerRevision })
    : reattributeVoiceMemo(id);
  yield* relabelCitingStories({ kind, id });
});

export const ReattributeVoiceSession = implementJob(ReattributeVoiceSessionDefinition, {
  run: reattributeVoiceSession,
});
