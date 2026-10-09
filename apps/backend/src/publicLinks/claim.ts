import { Cookies, HttpApp, HttpServerResponse } from "@effect/platform";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { PublicLinkKindSchema } from "@reintersect/effect/types";
import { backendUrl } from "@reintersect/effect/utils";
import { Duration, Effect, Option, Schema } from "effect";
import { putOneTime, readOneTime, takeOneTime } from "#connect/oneTimeStore";

const PUBLIC_LINK_CLAIM_COOKIE = "reintersect_public_link_claim";

const PUBLIC_LINK_CLAIM_TTL = Duration.minutes(10);

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: backendUrl.startsWith("https://"),
  path: "/",
} as const;

const PublicLinkClaimSchema = Schema.Struct({
  publicLinkId: Schema.String,
  kind: PublicLinkKindSchema,
});

const publicLinkClaimStore = {
  name: "public-link-claim",
  schema: PublicLinkClaimSchema,
  ttl: PUBLIC_LINK_CLAIM_TTL,
};

const claimSignupEmailKey = (nonce: string) =>
  `reintersect::connect::public-link-claim-email::{${nonce}}`;

const publicLinkClaimNonce = (cookieHeader: string | null | undefined) =>
  Option.fromNullable(cookieHeader).pipe(
    Option.flatMap((header) =>
      Option.fromNullable(Cookies.parseHeader(header)[PUBLIC_LINK_CLAIM_COOKIE]),
    ),
    Option.filter((nonce) => nonce.length > 0),
  );

const liveClaimNonce = Effect.fn("publicLinks.claim.liveNonce")(function* (
  cookieHeader: string | null | undefined,
) {
  const nonce = publicLinkClaimNonce(cookieHeader);

  if (Option.isNone(nonce)) return Option.none<string>();

  const claim = yield* readOneTime({ store: publicLinkClaimStore, id: nonce.value });

  return Option.as(claim, nonce.value);
});

export interface ClaimPublicLinkOptions {
  readonly claim: typeof PublicLinkClaimSchema.Type;
  readonly response: HttpServerResponse.HttpServerResponse;
}

export const claimPublicLink = Effect.fn("publicLinks.claim.put")(function* ({
  claim,
  response,
}: ClaimPublicLinkOptions) {
  const nonce = yield* putOneTime({ store: publicLinkClaimStore, value: claim });

  return yield* HttpServerResponse.setCookie(response, PUBLIC_LINK_CLAIM_COOKIE, nonce, {
    ...COOKIE_OPTIONS,
    maxAge: PUBLIC_LINK_CLAIM_TTL,
  }).pipe(Effect.orDie);
});

export interface PublicLinkSignupOptions {
  readonly cookieHeader: string | null | undefined;
  readonly email: string;
}

export const bindPublicLinkClaim = Effect.fn("publicLinks.claim.bindSignup")(function* ({
  cookieHeader,
  email,
}: PublicLinkSignupOptions) {
  const redis = yield* RedisClientService;

  const nonce = yield* liveClaimNonce(cookieHeader);

  if (Option.isNone(nonce)) return false;

  const key = claimSignupEmailKey(nonce.value);
  const signupEmail = email.toLowerCase();
  const bound = yield* redis.setIfAbsent(key, signupEmail, PUBLIC_LINK_CLAIM_TTL);

  if (bound) return true;

  return (yield* redis.get(key)) === signupEmail;
});

export interface ConsumePublicLinkClaimOptions {
  readonly cookieHeader: string | undefined;
  readonly workspaceId: string;
  readonly userId: string;
}

export const consumePublicLinkClaim = Effect.fn("publicLinks.claim.consume")(
  function* ({ cookieHeader, workspaceId, userId }: ConsumePublicLinkClaimOptions) {
    const analytics = yield* AnalyticsService;

    const nonce = publicLinkClaimNonce(cookieHeader);

    if (Option.isNone(nonce)) return;

    const claim = yield* takeOneTime({ store: publicLinkClaimStore, id: nonce.value });

    yield* HttpApp.appendPreResponseHandler((_request, response) =>
      Effect.succeed(
        HttpServerResponse.expireCookie(response, PUBLIC_LINK_CLAIM_COOKIE, COOKIE_OPTIONS),
      ),
    );

    if (Option.isNone(claim)) return;

    yield* analytics
      .forSubject({ userId, orgId: workspaceId })
      .capture("public_link_workspace_created", {
        link_kind: claim.value.kind,
        target_link_id: claim.value.publicLinkId,
        target_workspace_id: workspaceId,
      });
  },
  Effect.catchTag("RedisError", (error) =>
    Effect.logWarning("Failed to consume the public link claim", { cause: error }),
  ),
);
