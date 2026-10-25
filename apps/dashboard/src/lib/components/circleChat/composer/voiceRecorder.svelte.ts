import type { VoiceRecorderControls, VoiceRecorderPhase, VoiceRecording } from "./types";
import { m } from "@reintersect/copy/messages";
import { MEMO_MAX_MS } from "@reintersect/voice";
import { Effect, Match, Schema } from "effect";
import { attachmentTimestamp } from "$lib/components/agents/composer/attachmentNames";
import { decodeVoicePeaks, peaksFromSamples } from "./voicePeaks";

const MIME_TYPES = ["audio/webm;codecs=opus", "audio/mp4"] as const;

const AUDIO_BITS_PER_SECOND = 48_000;

const CHUNK_MS = 1000;

const TICK_MS = 100;

const ANALYSER_FFT_SIZE = 1024;

const LEVEL_GAIN = 2.5;

const FALLBACK_MIME_TYPE = "audio/webm";

const EXTENSIONS: Readonly<Record<string, string>> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
};

export class MicrophoneDeniedError extends Schema.TaggedError<MicrophoneDeniedError>()(
  "MicrophoneDeniedError",
  {},
) {}

export class MicrophoneMissingError extends Schema.TaggedError<MicrophoneMissingError>()(
  "MicrophoneMissingError",
  {},
) {}

export class MicrophoneUnavailableError extends Schema.TaggedError<MicrophoneUnavailableError>()(
  "MicrophoneUnavailableError",
  {},
) {}

export class VoiceRecordingEmptyError extends Schema.TaggedError<VoiceRecordingEmptyError>()(
  "VoiceRecordingEmptyError",
  {},
) {}

const errorName = (error: unknown) => (error instanceof DOMException ? error.name : "");

const microphoneError = (error: unknown) =>
  Match.value(errorName(error)).pipe(
    Match.whenOr("NotAllowedError", "SecurityError", () => new MicrophoneDeniedError()),
    Match.whenOr("NotFoundError", "OverconstrainedError", () => new MicrophoneMissingError()),
    Match.orElse(() => new MicrophoneUnavailableError()),
  );

const openMicrophone = Effect.tryPromise({
  try: () =>
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    }),
  catch: microphoneError,
});

const supportedMimeType = () => MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));

const baseMimeType = (type: string) => {
  const base = type.split(";")[0]?.trim() ?? "";

  return base.startsWith("audio/") ? base : FALLBACK_MIME_TYPE;
};

const stopped = (recorder: MediaRecorder) =>
  Effect.async<void>((resume) => {
    if (recorder.state === "inactive") {
      resume(Effect.void);
      return;
    }

    recorder.addEventListener("stop", () => resume(Effect.void), { once: true });
    recorder.stop();
  });

export class VoiceRecorder implements VoiceRecorderControls {
  #phase = $state<VoiceRecorderPhase>("requesting");
  #elapsedMs = $state(0);
  #stream: MediaStream | null = null;
  #recorder: MediaRecorder | null = null;
  #context: AudioContext | null = null;
  #analyser: AnalyserNode | null = null;
  #samples = new Float32Array(ANALYSER_FFT_SIZE);
  #chunks: Blob[] = [];
  #levels: number[] = [];
  #recordedMs = 0;
  #segmentStartedAt: number | null = null;
  #tick: ReturnType<typeof setInterval> | null = null;
  #released = false;

  get phase() {
    return this.#phase;
  }

  get elapsedMs() {
    return this.#elapsedMs;
  }

  start = () => {
    this.#phase = "requesting";

    Effect.runFork(
      openMicrophone.pipe(
        Effect.flatMap((stream) => this.#begin(stream)),
        Effect.match({
          onFailure: (error) => {
            this.#phase = Match.value(error).pipe(
              Match.tag("MicrophoneDeniedError", (): VoiceRecorderPhase => "denied"),
              Match.tag("MicrophoneMissingError", (): VoiceRecorderPhase => "missing"),
              Match.tag("MicrophoneUnavailableError", (): VoiceRecorderPhase => "failed"),
              Match.exhaustive,
            );
          },
          onSuccess: () => undefined,
        }),
      ),
    );
  };

  retry = () => {
    if (this.#phase === "denied" || this.#phase === "missing" || this.#phase === "failed") {
      this.start();
    }
  };

  level = () => {
    const analyser = this.#analyser;
    if (analyser === null || this.#phase !== "recording") return 0;

    analyser.getFloatTimeDomainData(this.#samples);

    const power = this.#samples.reduce((sum, sample) => sum + sample * sample, 0);

    return Math.min(1, Math.sqrt(power / this.#samples.length) * LEVEL_GAIN);
  };

  pause = () => {
    if (this.#phase !== "recording") return;

    this.#recorder?.pause();
    this.#closeSegment();
    this.#phase = "paused";
  };

  resume = () => {
    if (this.#phase !== "paused") return;

    this.#recorder?.resume();
    this.#segmentStartedAt = performance.now();
    this.#phase = "recording";
  };

  finish = () =>
    Effect.gen(this, function* () {
      const recorder = this.#recorder;
      if (recorder === null) return yield* new VoiceRecordingEmptyError();

      this.#closeSegment();
      this.#phase = "finishing";
      yield* stopped(recorder);

      const mimeType = baseMimeType(recorder.mimeType || FALLBACK_MIME_TYPE);
      const blob = new Blob(this.#chunks, { type: mimeType });
      const recordedMs = this.#recordedMs;
      const levels = Float32Array.from(this.#levels);

      this.release();
      if (blob.size === 0) return yield* new VoiceRecordingEmptyError();

      const decoded = yield* decodeVoicePeaks(blob).pipe(
        Effect.orElseSucceed(() => ({ peaks: peaksFromSamples(levels), durationMs: recordedMs })),
      );
      const fileName = m.voice_memos_file_name({
        timestamp: attachmentTimestamp(),
        extension: EXTENSIONS[mimeType] ?? "webm",
      });

      return {
        file: new File([blob], fileName, { type: mimeType }),
        durationMs: Math.min(MEMO_MAX_MS, decoded.durationMs > 0 ? decoded.durationMs : recordedMs),
        peaks: decoded.peaks,
        mimeType,
      } satisfies VoiceRecording;
    });

  release = () => {
    this.#released = true;
    this.#teardown();
  };

  #teardown() {
    const recorder = this.#recorder;

    this.#stopTick();
    if (recorder !== null && recorder.state !== "inactive") recorder.stop();

    for (const track of this.#stream?.getTracks() ?? []) track.stop();

    void this.#context?.close().catch(() => undefined);
    this.#stream = null;
    this.#recorder = null;
    this.#context = null;
    this.#analyser = null;
  }

  #begin(stream: MediaStream) {
    if (this.#released) {
      for (const track of stream.getTracks()) track.stop();
      return Effect.void;
    }

    this.#stream = stream;

    return Effect.try({
      try: () => this.#record(stream),
      catch: () => new MicrophoneUnavailableError(),
    }).pipe(Effect.tapError(() => Effect.sync(() => this.#teardown())));
  }

  #record(stream: MediaStream) {
    const recorder = new MediaRecorder(stream, {
      mimeType: supportedMimeType(),
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    });

    this.#recorder = recorder;
    this.#context = new AudioContext();

    const analyser = this.#context.createAnalyser();

    analyser.fftSize = ANALYSER_FFT_SIZE;
    this.#context.createMediaStreamSource(stream).connect(analyser);
    this.#analyser = analyser;
    recorder.addEventListener("dataavailable", ({ data }) => {
      if (data.size > 0) this.#chunks.push(data);
    });
    recorder.start(CHUNK_MS);
    this.#segmentStartedAt = performance.now();
    this.#phase = "recording";
    this.#tick = setInterval(this.#onTick, TICK_MS);
  }

  #onTick = () => {
    if (this.#phase !== "recording") return;

    const elapsed = this.#recordedMs + (performance.now() - (this.#segmentStartedAt ?? 0));

    this.#levels.push(this.level());
    this.#elapsedMs = Math.min(MEMO_MAX_MS, elapsed);
    if (elapsed < MEMO_MAX_MS) return;

    this.#recorder?.pause();
    this.#closeSegment();
    this.#phase = "capped";
  };

  #closeSegment() {
    const startedAt = this.#segmentStartedAt;
    if (startedAt === null) return;

    this.#recordedMs = Math.min(MEMO_MAX_MS, this.#recordedMs + performance.now() - startedAt);
    this.#elapsedMs = this.#recordedMs;
    this.#segmentStartedAt = null;
  }

  #stopTick() {
    if (this.#tick !== null) clearInterval(this.#tick);
    this.#tick = null;
  }
}
