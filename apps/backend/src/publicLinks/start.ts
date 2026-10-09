import { HttpServerResponse } from "@effect/platform";
import { AnalyticsService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Effect } from "effect";
import { clientAddress, consumeCallRateLimit } from "#routes/calls/rateLimits";
import { claimPublicLink } from "./claim";
import { resolveLiveLink } from "./liveness";

const AUTH_URL = new URL("/auth", appUrl).toString();

const authRedirect = () => HttpServerResponse.redirect(AUTH_URL, { status: 303 });

const startWithoutClaim = () => Effect.succeed(authRedirect());

const claimUnavailable = (error: { readonly _tag: string }) =>
  Effect.logWarning("Started a public link conversion without a claim", {
    causeTag: error._tag,
  }).pipe(Effect.as(authRedirect()));

export const startPublicLinkConversion = Effect.fn("publicLinks.start")(
  function* (token: string) {
    const analytics = yield* AnalyticsService;

    const address = yield* clientAddress;

    yield* consumeCallRateLimit({ rule: "publicLinkStart", subject: address });

    const link = yield* resolveLiveLink(token);
    const response = yield* claimPublicLink({
      claim: { publicLinkId: link.id, kind: link.kind },
      response: authRedirect(),
    });

    yield* analytics
      .forSubject({ userId: `public-link:${hashSecret(token)}`, orgId: link.organizationId })
      .capture("public_link_conversion_started", { link_kind: link.kind, target_link_id: link.id });

    return response;
  },
  Effect.catchTags({
    PublicLinkUnavailableError: startWithoutClaim,
    RateLimitError: startWithoutClaim,
    RedisError: claimUnavailable,
    DbError: claimUnavailable,
  }),
);
