import type { IntegrationProviderValue } from "#schema/integrations";
import { HttpServerRequest } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { dev } from "@reintersect/effect/utils";
import { Duration, Effect, Option, Schema } from "effect";
import { resolveAuthCookiePrefix } from "#auth/authCookiePrefix";
import { env } from "#env";
import { DbError, UnauthorizedError } from "#errors/index";
import { SessionAndUser } from "#middleware/auth/definition";
import { BetterAuth } from "#services/index";

const MOBILE_OAUTH_TTL = Duration.minutes(10);
const MOBILE_OAUTH_PREFIX = "reintersect::integration::mobile::";

const MobileOAuthState = Schema.Struct({
  provider: Schema.Literal("Github", "Linear", "Granola"),
  scope: Schema.Literal("member", "workspace"),
  memberId: Schema.String,
  orgId: Schema.String,
  userId: Schema.String,
  sessionCookie: Schema.String,
});

interface RememberMobileIntegrationOptions {
  readonly authorizeUrl: string;
  readonly provider: IntegrationProviderValue;
  readonly scope: "member" | "workspace";
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

const mobileOAuthKey = (state: string) => `${MOBILE_OAUTH_PREFIX}${state}`;

const sessionCookieFrom = (header: string) => {
  const name = `${resolveAuthCookiePrefix({ development: dev, stage: env.APP_STAGE })}.session_token`;
  return header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`) || part.startsWith(`__Secure-${name}=`));
};

export const rememberMobileIntegration = Effect.fn("integrations.mobile.remember")(function* ({
  authorizeUrl,
  provider,
  scope,
  memberId,
  orgId,
  userId,
}: RememberMobileIntegrationOptions) {
  const request = yield* Effect.serviceOption(HttpServerRequest.HttpServerRequest);
  if (Option.isNone(request) || request.value.headers["x-reintersect-product"] !== "mobile") {
    return;
  }

  const sessionCookie = sessionCookieFrom(request.value.headers.cookie ?? "");
  const state = Option.liftThrowable(() => new URL(authorizeUrl).searchParams.get("state"))();
  if (!sessionCookie || Option.isNone(state) || !state.value) {
    return yield* new UnauthorizedError({
      message: "Cannot start mobile integration authorization",
    });
  }

  const auth = yield* Effect.serviceOption(BetterAuth);
  if (Option.isNone(auth)) {
    return yield* new UnauthorizedError({ message: "Integration session unavailable" });
  }
  const verified = yield* auth.value.session.get(undefined, true).pipe(
    Effect.flatMap(Schema.decodeUnknown(SessionAndUser)),
    Effect.mapError(() => new UnauthorizedError({ message: "Integration session expired" })),
  );
  const { session, user } = verified;
  if (session.userId !== userId || user.id !== userId || session.activeOrganizationId !== orgId) {
    return yield* new UnauthorizedError({ message: "Integration session expired" });
  }

  const redis = yield* RedisClientService;
  yield* redis.set(
    mobileOAuthKey(state.value),
    { provider, scope, memberId, orgId, userId, sessionCookie },
    { expire: MOBILE_OAUTH_TTL },
  );
});

export const resolveIntegrationCallbackIdentity = Effect.fn("integrations.callback.identity")(
  function* (state: Option.Option<string>, provider: IntegrationProviderValue) {
    const redis = yield* RedisClientService;

    const raw = yield* Option.match(state, {
      onNone: () => Effect.succeed(null),
      onSome: (value) => redis.getAndDelete(mobileOAuthKey(value)),
    });
    const mobile = yield* Option.match(Option.fromNullable(raw), {
      onNone: () => Effect.succeed(Option.none<typeof MobileOAuthState.Type>()),
      onSome: (value) =>
        Schema.decodeUnknown(Schema.parseJson(MobileOAuthState))(value).pipe(
          Effect.map(Option.some),
          Effect.mapError(() => new UnauthorizedError({ message: "Invalid integration state" })),
        ),
    });

    if (Option.isSome(mobile) && mobile.value.provider !== provider) {
      return yield* new UnauthorizedError({ message: "Integration provider mismatch" });
    }

    const auth = yield* BetterAuth;

    const verified = yield* Option.match(mobile, {
      onNone: () => auth.session.get(undefined, true),
      onSome: ({ sessionCookie }) => auth.session.getForCookie(sessionCookie),
    }).pipe(
      Effect.flatMap(Schema.decodeUnknown(SessionAndUser)),
      Effect.mapError(() => new UnauthorizedError({ message: "Integration session expired" })),
    );
    const { session, user } = verified;
    if (!session.activeOrganizationId) {
      return yield* new UnauthorizedError({ message: "Integration session expired" });
    }

    const orgId = Option.isSome(mobile) ? mobile.value.orgId : session.activeOrganizationId;
    if (
      Option.isSome(mobile) &&
      (mobile.value.userId !== user.id ||
        mobile.value.userId !== session.userId ||
        mobile.value.orgId !== session.activeOrganizationId)
    ) {
      return yield* new UnauthorizedError({ message: "Integration initiator changed" });
    }

    const db = yield* PrismaService;
    const member = yield* db.member
      .findFirst({
        where: {
          userId: user.id,
          organizationId: orgId,
          deactivated: false,
          ...(Option.isSome(mobile) ? { id: mobile.value.memberId } : {}),
        },
        select: { id: true, role: true, userId: true, organizationId: true },
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to verify integration member" })));

    if (!member) return yield* new UnauthorizedError({ message: "Integration membership ended" });
    if (
      Option.isSome(mobile) &&
      mobile.value.scope === "workspace" &&
      member.role !== "owner" &&
      member.role !== "admin"
    ) {
      return yield* new UnauthorizedError({ message: "Integration administration ended" });
    }

    return {
      member,
      orgId,
      user,
      mobileScope: Option.map(mobile, (record) => record.scope),
    };
  },
);
