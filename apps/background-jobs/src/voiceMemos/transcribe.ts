import type { VoiceMemoFailureReason } from "@reintersect/effect/services";
import type { OpenExternalItem } from "#people/openExternalItems";
import type { LoadedVoiceMemo } from "./load.ts";
import type { MemoAudience } from "./types.ts";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { isNamedResolution } from "@reintersect/voice";
import { Array, Effect, Option } from "effect";
import { resolveExternalItems } from "#people/externalResolution";
import { loadOpenExternalItems } from "#people/openExternalItems";
import { captureFailed, captureTranscribed } from "./analytics.ts";
import { listenToMemo, memoAudioUrl } from "./audio.ts";
import { enrollMemoVoices } from "./enroll.ts";
import { recordMemoExternals } from "./externals.ts";
import { fanOutVoiceMemo } from "./fanout.ts";
import { identifySpeakers } from "./identify.ts";
import { transcriptPlan, voiceModelOf } from "./join.ts";
import { loadMemoAudience, loadVoiceMemo } from "./load.ts";
import {
  beginTranscription,
  enrolmentWritten,
  markFailed,
  markReady,
  writeTranscript,
} from "./persist.ts";
import { memoExternalSpeakers, memoItemsScope, memoOpenCandidates } from "./resolved.ts";
import { loadPersistedTranscript, memoSummaryCredits } from "./speakers.ts";
import { summarizeMemo } from "./summary.ts";

interface ListenAndIdentifyOptions {
  readonly memo: LoadedVoiceMemo;
  readonly audience: MemoAudience;
}

const listenAndIdentify = Effect.fn("voiceMemos.listenAndIdentify")(function* ({
  memo,
  audience,
}: ListenAndIdentifyOptions) {
  const audioUrl = yield* memoAudioUrl(memo.fileUpload);
  const { transcript, diarized } = yield* listenToMemo({ audioUrl, keyterms: audience.keyterms });
  const plan = transcriptPlan({ words: transcript.words, diarization: diarized });
  const model = voiceModelOf(diarized);
  const { candidates, resolved } = yield* identifySpeakers({
    organizationId: memo.organizationId,
    speakers: plan.speakers,
    model,
    senderPersonId: audience.senderPersonId,
    candidatePersonIds: audience.candidatePersonIds,
  });
  const speakerIds = yield* writeTranscript({
    memoId: memo.id,
    plan,
    resolved,
    language: transcript.language,
  });

  yield* enrollMemoVoices({
    memoId: memo.id,
    organizationId: memo.organizationId,
    fileUploadId: memo.fileUploadId,
    durationMs: Math.max(memo.durationMs, transcript.durationMs),
    model,
    speakers: plan.speakers,
    resolved,
    speakerIds,
    senderPersonId: audience.senderPersonId,
    candidates,
  });
});

export const transcribeVoiceMemo = Effect.fn("voiceMemos.transcribe")(function* (memoId: string) {
  const loaded = yield* loadVoiceMemo(memoId);

  if (Option.isNone(loaded)) {
    return yield* Effect.logInfo("Skipped a voice memo that no longer exists", { memoId });
  }

  const memo = loaded.value;

  if (memo.status === "ready" || memo.status === "failed") {
    return yield* Effect.logInfo("Skipped a voice memo that already settled", {
      memoId,
      status: memo.status,
    });
  }

  const resuming = yield* Effect.if(memo.status === "transcribing" && memo._count.speakers > 0, {
    onTrue: () => enrolmentWritten(memoId),
    onFalse: () => Effect.succeed(false),
  });
  const started = yield* beginTranscription(memoId);

  if (!started) return;

  const audience = yield* loadMemoAudience(memo);

  yield* listenAndIdentify({ memo, audience }).pipe(Effect.unless(() => resuming));

  const { speakers, segments } = yield* loadPersistedTranscript(memoId);
  const openItems = yield* Option.match(memoItemsScope(memo), {
    onNone: () => Effect.succeed(Array.empty<OpenExternalItem>()),
    onSome: (scope) =>
      loadOpenExternalItems({
        organizationId: memo.organizationId,
        personIds: Array.map(memoExternalSpeakers(speakers), ({ personId }) => personId),
        scope,
      }),
  });
  const summarized = yield* summarizeMemo({
    memoId,
    organizationId: memo.organizationId,
    teamId: memo.teamId,
    senderUserId: memo.sender.userId,
    senderPersonId: audience.senderPersonId,
    circleName: memo.team?.name ?? null,
    audience: audience.listeners,
    durationMs: memo.durationMs,
    speakers,
    segments,
    open: memoOpenCandidates({ speakers, items: openItems }),
  });
  const transcribedAt = yield* markReady({
    memoId,
    ...summarized,
    credits: memoSummaryCredits(speakers),
  });

  if (Option.isNone(transcribedAt)) return;

  yield* resolveExternalItems({
    resolutions: Array.map(summarized.resolutions, ({ target, id, segmentSeq }) => ({
      target,
      id,
      ref: `${memoId}:${segmentSeq}`,
    })),
    mechanism: "auto",
    subject: {
      memberId: memo.senderMemberId,
      userId: memo.sender.userId,
      orgId: memo.organizationId,
      circleId: memo.teamId ?? undefined,
    },
  }).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(summarized.resolutions)),
    logAndIgnoreFailure({ label: "Couldn't close what a voice memo answered" }),
  );

  yield* captureTranscribed({
    memo,
    voices: speakers.length,
    identified: Array.filter(speakers, ({ resolution }) => isNamedResolution(resolution)).length,
  }).pipe(logAndIgnoreFailure({ label: "Couldn't record a transcribed voice memo" }));
  yield* Effect.transposeMapOption(
    Option.filter(summarized.summary, () => memo.memberChatMessageId !== null),
    (summary) =>
      recordMemoExternals({
        memoId,
        organizationId: memo.organizationId,
        teamId: memo.teamId,
        postId: Option.none(),
        senderMemberId: memo.senderMemberId,
        sentAt: memo.createdAt,
        summary,
        speakers,
        segments,
      }),
  );
  yield* fanOutVoiceMemo({
    memo,
    transcriptRevision: memo.transcriptRevision + 1,
    transcribedAt,
  });
});

export interface FailVoiceMemoOptions {
  readonly memoId: string;
  readonly reason: VoiceMemoFailureReason;
}

export const failVoiceMemo = Effect.fn("voiceMemos.fail")(function* ({
  memoId,
  reason,
}: FailVoiceMemoOptions) {
  const loaded = yield* loadVoiceMemo(memoId);

  if (Option.isNone(loaded)) return;

  const memo = loaded.value;
  const flipped = yield* markFailed({ memoId, reason });

  if (!flipped) return;

  yield* captureFailed({ memo, reason }).pipe(
    logAndIgnoreFailure({ label: "Couldn't record a failed voice memo" }),
  );
  yield* fanOutVoiceMemo({
    memo,
    transcriptRevision: memo.transcriptRevision,
    transcribedAt: Option.none(),
  });
});
