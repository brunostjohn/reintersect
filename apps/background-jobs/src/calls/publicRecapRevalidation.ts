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
import { Array, Effect, Option, type Redacted } from "effect";
import {
  publicPageRevalidationUrls,
  REVALIDATE_CONCURRENCY,
  revalidateSharePage,
  sharedIsrBypassToken,
} from "#lib/shareAppRevalidation";

export interface PublicRecapRevalidationUrlsOptions {
  readonly origin: string;
  readonly token: string;
}

export const publicRecapRevalidationUrls = (options: PublicRecapRevalidationUrlsOptions) =>
  publicPageRevalidationUrls(getPublicCallRecapPermalink(options));

export const publicRsvpRevalidationUrls = (options: PublicRecapRevalidationUrlsOptions) =>
  publicPageRevalidationUrls(getPublicCallRsvpPermalink(options));

type PublicPageSurface = "recap" | "rsvp";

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

  const outcomes = yield* revalidateSharePage({
    urls: surfaceUrls(page),
    bypassToken,
    logContext: { surface, callId, tokenHash },
  });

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
