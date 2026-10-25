import type { DiarizationResult } from "@reintersect/effect/services";
import type { LoadedVoiceMemo } from "./load.ts";
import { BatchTranscription, S3Service, SpeakerDiarization } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { AUDIO_URL_TTL_SECONDS } from "./constants.ts";

export const memoAudioUrl = Effect.fn("voiceMemos.audioUrl")(function* (
  upload: LoadedVoiceMemo["fileUpload"],
) {
  const s3 = yield* S3Service;

  return yield* s3.getFile({
    key: upload.objectUrl,
    cdn: upload.bucket,
    expireIn: AUDIO_URL_TTL_SECONDS,
    disposition: "inline",
  });
});

export interface ListenOptions {
  readonly audioUrl: string;
  readonly keyterms: ReadonlyArray<string>;
}

export const listenToMemo = Effect.fn("voiceMemos.listen")(function* ({
  audioUrl,
  keyterms,
}: ListenOptions) {
  const transcription = yield* BatchTranscription;
  const diarization = yield* SpeakerDiarization;

  const voices = diarization.diarize({ audioUrl }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("VoiceServiceError", (error) =>
      Effect.logWarning("Couldn't tell the voices in a memo apart; attributing it to the sender", {
        reason: error.reason,
      }).pipe(Effect.as(Option.none<DiarizationResult>())),
    ),
  );
  const [transcript, diarized] = yield* Effect.all(
    [transcription.transcribe({ audioUrl, keyterms }), voices],
    { concurrency: 2 },
  );

  yield* Effect.annotateCurrentSpan({
    "voice_memo.word_count": transcript.words.length,
    "voice_memo.diarized": Option.isSome(diarized),
  });

  return { transcript, diarized };
});
