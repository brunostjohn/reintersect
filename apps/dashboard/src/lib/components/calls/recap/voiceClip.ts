import type { VoiceClipResult } from "./types";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "@effect/platform";
import { attachmentFileUrl } from "@reintersect/tiptap-svelte";
import { Array, Effect, Layer, Option, Schema } from "effect";
import { API_URL } from "$lib/constants";
import { productHeaders } from "$lib/product";

const SpeakerClipsSchema = Schema.Array(
  Schema.Struct({
    clipId: Schema.NonEmptyString,
    startMs: Schema.NonNegativeInt,
    endMs: Schema.NonNegativeInt,
    speechMs: Schema.NonNegativeInt,
  }),
);

const MemoClipRangeSchema = Schema.Struct({
  fileUploadId: Schema.NonEmptyString,
  startMs: Schema.NonNegativeInt,
  endMs: Schema.NonNegativeInt,
});

const clipHttp = FetchHttpClient.layer.pipe(
  Layer.provide(
    Layer.succeed(FetchHttpClient.RequestInit, {
      credentials: "include",
      redirect: "manual",
      headers: { ...productHeaders(), accept: "application/json" },
    }),
  ),
);

const OPAQUE_REDIRECT_STATUS = 0;

const isRedirect = (status: number) =>
  status === OPAQUE_REDIRECT_STATUS || (status >= 300 && status < 400);

export const voiceClipUrl = (clipId: string) =>
  `${API_URL}/voice/clips/${encodeURIComponent(clipId)}`;

const speakerClipsUrl = (callParticipantId: string) =>
  `${API_URL}/voice/speakers/clips?callParticipantId=${encodeURIComponent(callParticipantId)}`;

export const loadVoiceClip = (callParticipantId: string) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;

      const clips = yield* HttpClientResponse.schemaBodyJson(SpeakerClipsSchema)(
        yield* HttpClientResponse.filterStatusOk(
          yield* http.get(speakerClipsUrl(callParticipantId)),
        ),
      );
      const best = Array.head(clips);

      if (Option.isNone(best)) return { kind: "none" } satisfies VoiceClipResult;

      const url = voiceClipUrl(best.value.clipId);
      const response = yield* http.get(url);

      if (isRedirect(response.status)) return { kind: "audio", url } satisfies VoiceClipResult;

      const range = yield* HttpClientResponse.schemaBodyJson(MemoClipRangeSchema)(
        yield* HttpClientResponse.filterStatusOk(response),
      );

      return {
        kind: "range",
        url: attachmentFileUrl({ fileUploadId: range.fileUploadId }),
        startMs: range.startMs,
        endMs: range.endMs,
      } satisfies VoiceClipResult;
    }).pipe(Effect.scoped, Effect.provide(clipHttp)),
  );
