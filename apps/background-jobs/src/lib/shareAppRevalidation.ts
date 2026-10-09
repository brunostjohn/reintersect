import { HttpClient, HttpClientRequest } from "@effect/platform";
import { Config, Duration, Effect, Option, Redacted, Schedule, Schema } from "effect";

const SHARED_ISR_BYPASS_HEADER = "x-prerender-revalidate";

const SHARED_ISR_BYPASS_TOKEN_MIN_LENGTH = 32;

const REVALIDATE_TIMEOUT = Duration.seconds(10);

const REVALIDATE_IMAGE_TIMEOUT = Duration.seconds(30);

export const REVALIDATE_CONCURRENCY = 4;

const REVALIDATE_RETRY = Schedule.exponential(Duration.millis(500)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export const sharedIsrBypassToken = Config.option(
  Config.redacted("SHARED_ISR_BYPASS_TOKEN").pipe(
    Config.validate({
      message: `SHARED_ISR_BYPASS_TOKEN must be at least ${SHARED_ISR_BYPASS_TOKEN_MIN_LENGTH} characters`,
      validation: (token) => Redacted.value(token).length >= SHARED_ISR_BYPASS_TOKEN_MIN_LENGTH,
    }),
  ),
);

class ShareAppServerError extends Schema.TaggedError<ShareAppServerError>()("ShareAppServerError", {
  status: Schema.Number,
}) {}

export const publicPageRevalidationUrls = (page: string) =>
  [
    { kind: "page", url: page },
    { kind: "data", url: `${page}/__data.json` },
    { kind: "image", url: `${page}/og.png` },
  ] as const;

interface RevalidateUrlOptions {
  readonly url: string;
  readonly bypassToken: Redacted.Redacted;
  readonly timeout: Duration.Duration;
}

const revalidateUrl = Effect.fn("shareApp.revalidateUrl")(function* ({
  url,
  bypassToken,
  timeout,
}: RevalidateUrlOptions) {
  const client = (yield* HttpClient.HttpClient).pipe(HttpClient.withTracerDisabledWhen(() => true));

  const response = yield* client
    .execute(
      HttpClientRequest.get(url).pipe(
        HttpClientRequest.setHeader(SHARED_ISR_BYPASS_HEADER, Redacted.value(bypassToken)),
      ),
    )
    .pipe(
      Effect.timeout(timeout),
      Effect.filterOrFail(
        (answer) => answer.status < 500,
        (answer) => new ShareAppServerError({ status: answer.status }),
      ),
      Effect.retry(REVALIDATE_RETRY),
    );

  return response.status;
});

export interface RevalidateSharePageOptions {
  readonly urls: ReadonlyArray<{ readonly kind: string; readonly url: string }>;
  readonly bypassToken: Redacted.Redacted;
  readonly logContext: Readonly<Record<string, string>>;
}

export const revalidateSharePage = Effect.fn("shareApp.revalidatePage")(
  ({ urls, bypassToken, logContext }: RevalidateSharePageOptions) =>
    Effect.forEach(
      urls,
      ({ kind, url }) =>
        revalidateUrl({
          url,
          bypassToken,
          timeout: kind === "image" ? REVALIDATE_IMAGE_TIMEOUT : REVALIDATE_TIMEOUT,
        }).pipe(
          Effect.tapError((error) =>
            Effect.logWarning("Revalidating a public page URL failed", {
              ...logContext,
              kind,
              reason: error._tag,
            }),
          ),
          Effect.option,
          Effect.map((status) => ({ kind, status: Option.getOrNull(status) })),
        ),
      { concurrency: "unbounded" },
    ),
);
