import { Effect, Either, Stream } from "effect";

export interface StagedUploadBody {
  readonly payload: FormData;
  readonly total: number;
  readonly onProgress: (progress: number) => Effect.Effect<void>;
}

interface SentBytes {
  readonly sent: number;
  readonly shown: number;
}

interface StreamProbe {
  duplexRead: boolean;
}

export const percentSent = (sent: number, total: number) =>
  total > 0 ? Math.min(100, Math.floor((sent * 100) / total)) : 0;

export const requestStreamsSupported = (url: string) => {
  const probe: StreamProbe = { duplexRead: false };

  return Either.try(() => {
    const init = {
      method: "POST",
      body: new ReadableStream<Uint8Array>(),
      get duplex() {
        probe.duplexRead = true;

        return "half" as const;
      },
    };

    return new Request(url, init).headers.has("Content-Type");
  }).pipe(
    Either.match({
      onLeft: () => false,
      onRight: (typed) => probe.duplexRead && !typed,
    }),
  );
};

export const countedBody = <E>(
  { payload, total, onProgress }: StagedUploadBody,
  onError: (error: unknown) => E,
) => {
  const encoded = new Response(payload);

  return {
    contentType: encoded.headers.get("content-type") ?? undefined,
    stream: Stream.fromReadableStream({
      evaluate: () => encoded.body ?? new ReadableStream<Uint8Array>(),
      onError,
    }).pipe(
      Stream.mapAccumEffect({ sent: 0, shown: -1 }, ({ sent, shown }: SentBytes, chunk) => {
        const reached = sent + chunk.byteLength;
        const progress = percentSent(reached, total);

        return Effect.as(
          Effect.when(onProgress(progress), () => progress > shown),
          [{ sent: reached, shown: Math.max(shown, progress) }, chunk] as const,
        );
      }),
    ),
  };
};
