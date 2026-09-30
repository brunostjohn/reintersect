import { HttpClient, HttpClientRequest } from "@effect/platform";
import {
  evictPublicRecap,
  evictPublicRsvps,
  forgetPublicRecapPath,
  forgetPublicRsvpPath,
  hashSecret,
} from "@reintersect/effect/calls";
import {
  getPublicCallRecapPermalink,
  getPublicCallRsvpPermalink,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Array, Config, Duration, Effect, Option, Redacted, Schedule, Schema } from "effect";

const SHARED_ISR_BYPASS_HEADER = "x-prerender-revalidate";

const SHARED_ISR_BYPASS_TOKEN_MIN_LENGTH = 32;

const REVALIDATE_TIMEOUT = Duration.seconds(10);

const REVALIDATE_IMAGE_TIMEOUT = Duration.seconds(30);

const REVALIDATE_CONCURRENCY = 4;

const REVALIDATE_RETRY = Schedule.exponential(Duration.millis(500)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

const sharedIsrBypassToken = Config.option(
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

export interface PublicRecapRevalidationUrlsOptions {
  readonly origin: string;
  readonly token: string;
}

const publicPageRevalidationUrls = (page: string) =>
  [
    { kind: "page", url: page },
    { kind: "data", url: `${page}/__data.json` },
    { kind: "image", url: `${page}/og.png` },
  ] as const;

export const publicRecapRevalidationUrls = (options: PublicRecapRevalidationUrlsOptions) =>
  publicPageRevalidationUrls(getPublicCallRecapPermalink(options));

export const publicRsvpRevalidationUrls = (options: PublicRecapRevalidationUrlsOptions) =>
  publicPageRevalidationUrls(getPublicCallRsvpPermalink(options));

type PublicPageSurface = "recap" | "rsvp";

interface RevalidateUrlOptions {
  readonly url: string;
  readonly bypassToken: Redacted.Redacted;
  readonly timeout: Duration.Duration;
}

const revalidateUrl = Effect.fn("calls.publicRecap.revalidateUrl")(function* ({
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

interface TrackedPublicPage {
  readonly surface: PublicPageSurface;
  readonly callId: string;
  readonly token: string;
}

interface RevalidatePublicPageOptions extends TrackedPublicPage {
  readonly bypassToken: Redacted.Redacted;
}

const surfaceUrls = ({ surface, token }: TrackedPublicPage) =>
  surface === "recap"
    ? publicRecapRevalidationUrls({ origin: shareUrl, token })
    : publicRsvpRevalidationUrls({ origin: shareUrl, token });

const forgetSurfacePath = ({ surface, callId, token }: TrackedPublicPage) =>
  surface === "recap"
    ? forgetPublicRecapPath({ callId, token })
    : forgetPublicRsvpPath({ callId, token });

const revalidatePublicPage = Effect.fn("calls.publicRecap.revalidatePath")(function* ({
  bypassToken,
  ...page
}: RevalidatePublicPageOptions) {
  const { surface, callId, token } = page;
  const tokenHash = hashSecret(token).slice(0, 12);

  const outcomes = yield* Effect.forEach(
    surfaceUrls(page),
    ({ kind, url }) =>
      revalidateUrl({
        url,
        bypassToken,
        timeout: kind === "image" ? REVALIDATE_IMAGE_TIMEOUT : REVALIDATE_TIMEOUT,
      }).pipe(
        Effect.tapError((error) =>
          Effect.logWarning("Revalidating a public page URL failed", {
            surface,
            callId,
            tokenHash,
            kind,
            reason: error._tag,
          }),
        ),
        Effect.option,
        Effect.map((status) => ({ kind, status: Option.getOrNull(status) })),
      ),
    { concurrency: "unbounded" },
  );

  yield* Effect.logInfo("Revalidated a public page path", {
    surface,
    callId,
    tokenHash,
    outcomes,
  });

  yield* forgetSurfacePath(page).pipe(
    Effect.when(() =>
      Array.some(outcomes, ({ kind, status }) => kind === "page" && status === 404),
    ),
    Effect.catchTag("RedisError", () =>
      Effect.logWarning("Forgetting a revoked public page path failed", {
        surface,
        callId,
        tokenHash,
      }),
    ),
  );
});

export const refreshPublicRecaps = Effect.fn("calls.publicRecap.refresh")(function* (
  callIds: ReadonlyArray<string>,
) {
  const evicted = yield* Effect.forEach(callIds, (callId) =>
    Effect.map(
      Effect.all([evictPublicRecap(callId), evictPublicRsvps(callId)]),
      ([recapTokens, rsvpTokens]) => [
        ...Array.map(recapTokens, (token) => ({ surface: "recap" as const, callId, token })),
        ...Array.map(rsvpTokens, (token) => ({ surface: "rsvp" as const, callId, token })),
      ],
    ),
  );
  const bypassToken = yield* Effect.orDie(sharedIsrBypassToken);

  if (Option.isNone(bypassToken)) {
    return yield* Effect.logDebug(
      "Skipped public recap revalidation because SHARED_ISR_BYPASS_TOKEN is not set",
      { callCount: callIds.length },
    );
  }

  yield* Effect.forEach(
    Array.flatten(evicted),
    (page) => revalidatePublicPage({ ...page, bypassToken: bypassToken.value }),
    { concurrency: REVALIDATE_CONCURRENCY, discard: true },
  );
});
