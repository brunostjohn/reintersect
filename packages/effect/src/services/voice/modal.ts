import type {
  DiarizeInput,
  SpeakerDiarizationShape,
  SpeakerEmbeddingShape,
  VoiceServiceEndpoint,
  VoiceServiceErrorReason,
  VoiceStreamTransportShape,
} from "./types";
import { Headers, HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Duration, Effect, flow, Layer, Match, Option, Schedule, Schema } from "effect";
import { VOICE_SERVICE_HEADER_NAMES, voiceServiceEndpoint, voiceServiceHeaders } from "./config";
import { makeDiarizationStream, VoiceStreamTransportLive } from "./stream";
import {
  DiarizationResultSchema,
  EmbeddingResultSchema,
  modelKey,
  SpeakerDiarization,
  SpeakerEmbedding,
  VoiceServiceError,
  VoiceStreamTransport,
  VoiceWarmResponseSchema,
} from "./types";

const PCM_SAMPLE_RATE = 16_000;
const EMBED_MIN_SAMPLES = PCM_SAMPLE_RATE / 2;
const EMBED_MAX_SAMPLES = PCM_SAMPLE_RATE * 30;
const WARM_TIMEOUT = Duration.minutes(2);
const EMBED_TIMEOUT = Duration.seconds(90);
const DIARIZE_TIMEOUT = Duration.minutes(45);
const UNAUTHORIZED_STATUSES: ReadonlyArray<number> = [401, 403];
const BAD_AUDIO_STATUSES: ReadonlyArray<number> = [400, 413, 415, 422];
const OVERLOADED_STATUSES: ReadonlyArray<number> = [429, 503];
const HTTP_SERVER_ERROR = 500;

const VOICE_SERVICE_RETRY = Schedule.exponential("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

export const isTransientVoiceServiceError = (error: VoiceServiceError) =>
  error.reason === "Unavailable" || error.reason === "Overloaded";

const voiceError = (reason: VoiceServiceErrorReason, message: string) =>
  new VoiceServiceError({ reason, message });

const ServiceErrorBodySchema = Schema.Struct({
  reason: Schema.Literal("Unauthorized", "BadAudio", "Internal"),
  message: Schema.String,
});

const SERVICE_ERROR_MESSAGES = {
  Unauthorized: "The voice service rejected the credentials",
  BadAudio: "The voice service could not read the audio",
  Internal: "The voice service failed to process the request",
} satisfies Record<(typeof ServiceErrorBodySchema.Type)["reason"], string>;

const statusError = (status: number) =>
  Match.value(status).pipe(
    Match.when(
      (code) => UNAUTHORIZED_STATUSES.includes(code),
      () => voiceError("Unauthorized", SERVICE_ERROR_MESSAGES.Unauthorized),
    ),
    Match.when(
      (code) => BAD_AUDIO_STATUSES.includes(code),
      () => voiceError("BadAudio", SERVICE_ERROR_MESSAGES.BadAudio),
    ),
    Match.when(
      (code) => OVERLOADED_STATUSES.includes(code),
      () => voiceError("Overloaded", "The voice service is overloaded"),
    ),
    Match.when(
      (code) => code >= HTTP_SERVER_ERROR,
      (code) => voiceError("Unavailable", `The voice service failed with status ${code}`),
    ),
    Match.orElse((code) =>
      voiceError("Internal", `The voice service rejected the request with status ${code}`),
    ),
  );

const responseError = (response: HttpClientResponse.HttpClientResponse) =>
  HttpClientResponse.schemaBodyJson(ServiceErrorBodySchema)(response).pipe(
    Effect.map(({ reason }) => voiceError(reason, SERVICE_ERROR_MESSAGES[reason])),
    Effect.orElseSucceed(() => statusError(response.status)),
    Effect.flip,
  );

const disabled = () => voiceError("Disabled", "Voice identity is turned off");

const DISABLED_EMBEDDING = {
  embed: () => Effect.fail(disabled()),
} satisfies SpeakerEmbeddingShape;

const DISABLED_DIARIZATION = {
  warm: Effect.void,
  diarize: () => Effect.fail(disabled()),
  stream: () => Effect.fail(disabled()),
} satisfies SpeakerDiarizationShape;

export const SpeakerEmbeddingDisabled = Layer.succeed(SpeakerEmbedding, DISABLED_EMBEDDING);

export const SpeakerDiarizationDisabled = Layer.succeed(SpeakerDiarization, DISABLED_DIARIZATION);

interface VoiceSendOptions<A, I> {
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly schema: Schema.Schema<A, I>;
  readonly timeout: Duration.Duration;
}

const voiceRequests = (http: HttpClient.HttpClient, endpoint: VoiceServiceEndpoint) => {
  const client = http.pipe(
    HttpClient.mapRequest(
      flow(
        HttpClientRequest.prependUrl(endpoint.httpUrl),
        HttpClientRequest.setHeaders(voiceServiceHeaders(endpoint.credentials)),
        HttpClientRequest.acceptJson,
      ),
    ),
  );

  return <A, I>({ request, schema, timeout }: VoiceSendOptions<A, I>) =>
    client.execute(request).pipe(
      Effect.locallyWith(Headers.currentRedactedNames, Array.appendAll(VOICE_SERVICE_HEADER_NAMES)),
      Effect.mapError(() => voiceError("Unavailable", "The voice service could not be reached")),
      Effect.flatMap(
        HttpClientResponse.matchStatus({
          "2xx": (response) =>
            HttpClientResponse.schemaBodyJson(schema)(response).pipe(
              Effect.mapError(() =>
                voiceError(
                  "Internal",
                  "The voice service returned a response that could not be read",
                ),
              ),
            ),
          orElse: responseError,
        }),
      ),
      Effect.timeoutFail({
        duration: timeout,
        onTimeout: () => voiceError("Unavailable", "The voice service did not respond in time"),
      }),
      Effect.retry({ schedule: VOICE_SERVICE_RETRY, while: isTransientVoiceServiceError }),
    );
};

const modalEmbedding = (http: HttpClient.HttpClient, endpoint: VoiceServiceEndpoint) => {
  const send = voiceRequests(http, endpoint);

  const embed = Effect.fn("voice.embed")(function* (pcm: Int16Array) {
    yield* Effect.annotateCurrentSpan("voice.sample_count", pcm.length);
    yield* Effect.fail(
      voiceError("BadAudio", "Embedding audio must be 0.5 to 30 seconds long"),
    ).pipe(Effect.when(() => pcm.length < EMBED_MIN_SAMPLES || pcm.length > EMBED_MAX_SAMPLES));

    const result = yield* send({
      request: HttpClientRequest.post("/embed").pipe(
        HttpClientRequest.bodyUint8Array(
          new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
          "application/octet-stream",
        ),
      ),
      schema: EmbeddingResultSchema,
      timeout: EMBED_TIMEOUT,
    });

    yield* Effect.annotateCurrentSpan({
      "voice.model": result.model,
      "voice.model_version": result.modelVersion,
      "voice.speech_ms": result.speechMs,
    });

    return result;
  });

  return { embed } satisfies SpeakerEmbeddingShape;
};

interface ModalDiarizationOptions {
  readonly http: HttpClient.HttpClient;
  readonly endpoint: VoiceServiceEndpoint;
  readonly transport: VoiceStreamTransportShape;
}

const modalDiarization = ({ http, endpoint, transport }: ModalDiarizationOptions) => {
  const send = voiceRequests(http, endpoint);

  const warm = send({
    request: HttpClientRequest.get("/warm"),
    schema: VoiceWarmResponseSchema,
    timeout: WARM_TIMEOUT,
  }).pipe(
    Effect.tap((ready) =>
      Effect.annotateCurrentSpan({
        "voice.diarizer": ready.diarizer,
        "voice.embedder": modelKey(ready.embedder),
      }),
    ),
    Effect.asVoid,
    Effect.catchTag("VoiceServiceError", (error) =>
      Effect.logWarning("Voice service warm-up failed").pipe(
        Effect.annotateLogs({ reason: error.reason }),
      ),
    ),
    Effect.withSpan("voice.warm"),
  );

  const diarize = Effect.fn("voice.diarize")(function* ({ audioUrl }: DiarizeInput) {
    const result = yield* send({
      request: HttpClientRequest.post("/diarize").pipe(
        HttpClientRequest.bodyUnsafeJson({ audioUrl }),
      ),
      schema: DiarizationResultSchema,
      timeout: DIARIZE_TIMEOUT,
    });

    yield* Effect.annotateCurrentSpan({
      "voice.model": result.model,
      "voice.duration_ms": result.durationMs,
      "voice.segment_count": result.segments.length,
      "voice.speaker_count": result.speakers.length,
    });

    return result;
  });

  const stream = transport
    .open({ url: endpoint.streamUrl, credentials: endpoint.credentials })
    .pipe(Effect.flatMap(makeDiarizationStream));

  return { warm, diarize, stream: () => stream } satisfies SpeakerDiarizationShape;
};

export const SpeakerEmbeddingLive = Layer.effect(
  SpeakerEmbedding,
  Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;

    const endpoint = yield* voiceServiceEndpoint;
    return Option.match(endpoint, {
      onNone: () => DISABLED_EMBEDDING,
      onSome: (configured) => modalEmbedding(http, configured),
    });
  }),
);

export const SpeakerDiarizationModal = Layer.effect(
  SpeakerDiarization,
  Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;
    const transport = yield* VoiceStreamTransport;

    const endpoint = yield* voiceServiceEndpoint;
    return Option.match(endpoint, {
      onNone: () => DISABLED_DIARIZATION,
      onSome: (configured) => modalDiarization({ http, endpoint: configured, transport }),
    });
  }),
);

export const SpeakerDiarizationLive = SpeakerDiarizationModal.pipe(
  Layer.provide(VoiceStreamTransportLive),
);
