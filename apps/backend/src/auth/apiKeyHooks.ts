import type {
  ActiveApiKeyMember,
  ApiKeySessionScope,
  SanitizeAuthBeforeOptions,
} from "#auth/types";
import { PrismaService } from "@reintersect/database";
import { getApiKeyMemberId } from "@reintersect/effect/schema";
import { APIError } from "better-auth";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { Duration, Effect, Array as EffectArray, Match, Option, Schema } from "effect";
import { normalizeApiKeyCreateMetadata } from "#auth/apiKeyMetadata";
import { ReintersectRuntime } from "#effects";
import { isUsableSubscription } from "#schema/index";

const ApiKeySessionSchema = Schema.Struct({
  session: Schema.Struct({
    activeOrganizationId: Schema.optional(Schema.NullOr(Schema.String)),
  }),
  user: Schema.Struct({ id: Schema.String }),
});
const ApiKeyCreateBodySchema = Schema.Struct({
  expiresIn: Schema.optional(Schema.NullOr(Schema.Number)),
  metadata: Schema.optional(Schema.Unknown),
  name: Schema.optional(Schema.String),
  prefix: Schema.optional(Schema.String),
});
const RequestBodySchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });
const RevokeApiKeyBodySchema = Schema.Struct({
  enabled: Schema.Literal(false),
  keyId: Schema.String,
});
const SubscriptionUpgradeBodySchema = Schema.Struct({
  customerType: Schema.Literal("organization"),
  referenceId: Schema.String,
});
const StrictParseOptions = { onExcessProperty: "error" } as const;
const ApiKeyExpirationSeconds = [
  null,
  Duration.days(30).pipe(Duration.toSeconds),
  Duration.days(90).pipe(Duration.toSeconds),
  Duration.days(365).pipe(Duration.toSeconds),
] as const;

const invalidApiKeyRequest = (message: string) => new APIError("BAD_REQUEST", { message });

const authorizationFailure = () =>
  new APIError("INTERNAL_SERVER_ERROR", {
    message: "Failed to authorize the API key request",
  });

const inactiveMembership = () =>
  new APIError("FORBIDDEN", {
    message: "An active paid workspace membership is required",
  });

const missingApiKey = () => new APIError("NOT_FOUND", { message: "API key not found" });

const decodeBody = Effect.fn("auth.apiKey.decodeBody")(function* (body: unknown) {
  return yield* Schema.decodeUnknown(RequestBodySchema)(body).pipe(
    Effect.mapError(() => invalidApiKeyRequest("The API key request body is invalid")),
  );
});

const decodeCreateBody = Effect.fn("auth.apiKey.decodeCreateBody")(function* (body: unknown) {
  return yield* Schema.decodeUnknown(ApiKeyCreateBodySchema)(body, StrictParseOptions).pipe(
    Effect.mapError(() => invalidApiKeyRequest("The API key request body is invalid")),
  );
});

export const decodeApiKeyRevokeBody = Effect.fn("auth.apiKey.decodeRevokeBody")(function* (
  body: unknown,
) {
  return yield* Schema.decodeUnknown(RevokeApiKeyBodySchema)(body, StrictParseOptions).pipe(
    Effect.mapError(() => invalidApiKeyRequest("API keys may only be revoked")),
  );
});

const normalizeApiKeyExpiration = Effect.fn("auth.apiKey.normalizeExpiration")(function* (
  expiresIn: unknown,
) {
  const value = expiresIn === undefined ? Duration.days(90).pipe(Duration.toSeconds) : expiresIn;

  return yield* Effect.if(EffectArray.contains(ApiKeyExpirationSeconds, value), {
    onTrue: () => Effect.succeed(value),
    onFalse: () =>
      Effect.fail(invalidApiKeyRequest("API keys must expire in 30, 90, or 365 days, or never")),
  });
});

const decodeApiKeySession = Effect.fn("auth.apiKey.decodeSession")(function* (session: unknown) {
  const decoded = yield* Schema.decodeUnknown(ApiKeySessionSchema)(session).pipe(
    Effect.mapError(
      () => new APIError("UNAUTHORIZED", { message: "An active workspace is required" }),
    ),
  );
  const activeOrganizationId = yield* Effect.succeed(decoded.session.activeOrganizationId).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new APIError("UNAUTHORIZED", { message: "An active workspace is required" })),
    ),
  );

  return {
    activeOrganizationId,
    userId: decoded.user.id,
  } satisfies ApiKeySessionScope;
});

const loadActiveApiKeyMember = Effect.fn("auth.apiKey.loadActiveMember")(function* ({
  activeOrganizationId,
  userId,
}: ApiKeySessionScope) {
  const db = yield* PrismaService;

  const member = yield* db.member
    .findFirst({
      where: {
        deactivated: false,
        organizationId: activeOrganizationId,
        userId,
      },
      include: {
        organization: { include: { subscriptions: true } },
        user: true,
      },
    })
    .pipe(
      Effect.mapError(authorizationFailure),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(inactiveMembership())),
    );
  const active =
    member.user.banned !== true &&
    EffectArray.some(member.organization.subscriptions, isUsableSubscription);

  yield* Effect.if(active, {
    onTrue: () => Effect.void,
    onFalse: () => Effect.fail(inactiveMembership()),
  });

  return member satisfies ActiveApiKeyMember;
});

interface AssertOwnedApiKeyOptions {
  readonly keyId: string;
  readonly memberId: string;
  readonly userId: string;
}

const assertOwnedApiKey = Effect.fn("auth.apiKey.assertOwned")(function* ({
  keyId,
  memberId,
  userId,
}: AssertOwnedApiKeyOptions) {
  const db = yield* PrismaService;

  const existingKey = yield* db.apikey
    .findFirst({
      where: { id: keyId, userId },
      select: { metadata: true },
    })
    .pipe(
      Effect.mapError(
        () =>
          new APIError("INTERNAL_SERVER_ERROR", {
            message: "Failed to authorize the API key",
          }),
      ),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(missingApiKey())),
    );

  yield* Effect.if(getApiKeyMemberId(existingKey.metadata) === memberId, {
    onTrue: () => Effect.void,
    onFalse: () => Effect.fail(missingApiKey()),
  });
});

const sanitizeApiKeyCreate = Effect.fn("auth.apiKey.sanitizeCreate")(function* (
  body: unknown,
  member: ActiveApiKeyMember,
) {
  const submitted = yield* decodeCreateBody(body);
  const expiresIn = yield* normalizeApiKeyExpiration(submitted.expiresIn);
  const metadata = yield* normalizeApiKeyCreateMetadata(submitted.metadata, member.id);

  return {
    expiresIn,
    metadata,
    name: submitted.name,
    prefix: "rei_",
  };
});

interface SanitizeApiKeyRevokeOptions {
  readonly body: unknown;
  readonly memberId: string;
  readonly userId: string;
}

const sanitizeApiKeyRevoke = Effect.fn("auth.apiKey.sanitizeRevoke")(function* ({
  body,
  memberId,
  userId,
}: SanitizeApiKeyRevokeOptions) {
  const submitted = yield* decodeApiKeyRevokeBody(body);

  yield* assertOwnedApiKey({
    keyId: submitted.keyId,
    memberId,
    userId,
  });

  return submitted;
});

const countWorkspaceSeats = Effect.fn("auth.subscription.countWorkspaceSeats")(function* (
  workspaceId: string,
) {
  const db = yield* PrismaService;

  const count = yield* db.member
    .count({ where: { deactivated: false, organizationId: workspaceId } })
    .pipe(
      Effect.mapError(
        () =>
          new APIError("INTERNAL_SERVER_ERROR", {
            message: "Failed to calculate workspace seats",
          }),
      ),
    );

  return Math.max(count, 1);
});

const applySubscriptionSeats = Effect.fn("auth.subscription.applySeats")(function* (
  submitted: Readonly<Record<string, unknown>>,
) {
  const upgrade = yield* Schema.decodeUnknown(SubscriptionUpgradeBodySchema)(submitted).pipe(
    Effect.option,
  );

  return yield* Option.match(upgrade, {
    onNone: () => Effect.succeed(submitted),
    onSome: ({ referenceId }) =>
      countWorkspaceSeats(referenceId).pipe(Effect.map((seats) => ({ ...submitted, seats }))),
  });
});

const sanitizeSubscriptionUpgrade = Effect.fn("auth.subscription.sanitizeUpgrade")(function* (
  path: string,
  body: unknown,
) {
  return yield* Match.value(path).pipe(
    Match.when("/subscription/upgrade", () =>
      decodeBody(body).pipe(Effect.flatMap(applySubscriptionSeats)),
    ),
    Match.orElse(() => Effect.succeed(body)),
  );
});

const sanitizeApiKeyMutation = Effect.fn("auth.apiKey.sanitizeMutation")(function* ({
  body,
  loadSession,
  path,
}: SanitizeAuthBeforeOptions) {
  const authSession = yield* loadSession;
  const scope = yield* decodeApiKeySession(authSession);
  const member = yield* loadActiveApiKeyMember(scope);

  return yield* Match.value(path).pipe(
    Match.when("/api-key/create", () => sanitizeApiKeyCreate(body, member)),
    Match.when("/api-key/update", () =>
      sanitizeApiKeyRevoke({ body, memberId: member.id, userId: scope.userId }),
    ),
    Match.orElse(() => Effect.fail(invalidApiKeyRequest("API keys are immutable"))),
  );
});

export const sanitizeAuthBefore = Effect.fn("auth.sanitizeBefore")(function* ({
  body,
  loadSession,
  path,
}: SanitizeAuthBeforeOptions) {
  return yield* Match.value(path).pipe(
    Match.when("/api-key/delete", () =>
      Effect.fail(invalidApiKeyRequest("API keys are immutable")),
    ),
    Match.when(
      (currentPath) => currentPath === "/api-key/create" || currentPath === "/api-key/update",
      (currentPath) => sanitizeApiKeyMutation({ body, loadSession, path: currentPath }),
    ),
    Match.orElse((currentPath) => sanitizeSubscriptionUpgrade(currentPath, body)),
  );
});

export const ReintersectAuthBeforeHook = createAuthMiddleware((ctx) =>
  sanitizeAuthBefore({
    body: ctx.body,
    loadSession: Effect.tryPromise({
      try: () => getSessionFromCtx(ctx),
      catch: () => new APIError("UNAUTHORIZED", { message: "An active workspace is required" }),
    }),
    path: ctx.path,
  }).pipe(
    Effect.map((sanitizedBody) => ({ context: { body: sanitizedBody } })),
    ReintersectRuntime.runPromise,
  ),
);
