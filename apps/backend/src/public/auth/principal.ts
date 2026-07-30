import type { AuthenticateApiKeyOptions } from "#public/types";
import {
  ReintersectApiInsufficientAccessError,
  ReintersectApiKeyMissingError,
  ReintersectApiMemberInactiveError,
  ReintersectApiSubscriptionRequiredError,
} from "@reintersect/api/errors";
import { ReintersectApiPrincipalSchema } from "@reintersect/api/server";
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { isUsableSubscription } from "#schema/index";
import { decodeVerifiedApiKeyMetadata } from "./metadata";
import { authenticationUnavailable, invalidApiKey, verificationError } from "./principalErrors";

export const authenticateApiKey = Effect.fn("reintersectApi.auth.authenticate")(function* ({
  auth,
  db,
  requiredAccess,
  token,
}: AuthenticateApiKeyOptions) {
  const apiKey = Redacted.value(token);

  yield* Effect.if(apiKey.length > 0, {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new ReintersectApiKeyMissingError(
          reintersectApiErrorFields("A bearer API key is required."),
        ),
      ),
  });
  yield* Effect.if(apiKey.startsWith("rei_"), {
    onTrue: () => Effect.void,
    onFalse: () => Effect.fail(invalidApiKey()),
  });

  const verification = yield* auth.apiKey
    .verify({ key: apiKey })
    .pipe(Effect.catchTag("BetterAuthError", () => Effect.fail(authenticationUnavailable())));

  yield* Effect.if(verification.valid, {
    onTrue: () => Effect.void,
    onFalse: () => Effect.fail(verificationError(verification.error)),
  });

  const key = yield* Effect.succeed(verification.key).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(verificationError(verification.error)),
    ),
  );
  const metadata = yield* decodeVerifiedApiKeyMetadata(key.metadata);
  const member = yield* db.member
    .findUnique({
      where: { id: metadata.memberId },
      include: { organization: { include: { subscriptions: true } }, user: true },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () => Effect.fail(authenticationUnavailable())),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(invalidApiKey())),
    );

  yield* Effect.if(member.userId === key.referenceId, {
    onTrue: () => Effect.void,
    onFalse: () => Effect.fail(invalidApiKey()),
  });
  yield* Effect.if(!member.deactivated && member.user.banned !== true, {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new ReintersectApiMemberInactiveError(
          reintersectApiErrorFields("The API key member is inactive."),
        ),
      ),
  });
  yield* Effect.if(Array.some(member.organization.subscriptions, isUsableSubscription), {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new ReintersectApiSubscriptionRequiredError(
          reintersectApiErrorFields("An active subscription is required."),
        ),
      ),
  });
  yield* Effect.if(requiredAccess === "read" || metadata.access === "readWrite", {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new ReintersectApiInsufficientAccessError({
          ...reintersectApiErrorFields("This operation requires read-write access."),
          required: "readWrite",
        }),
      ),
  });

  return yield* Schema.decodeUnknown(ReintersectApiPrincipalSchema)({
    access: metadata.access,
    apiKeyId: key.id,
    memberId: member.id,
    userId: member.userId,
    workspaceId: member.organizationId,
  }).pipe(Effect.catchTag("ParseError", () => Effect.fail(invalidApiKey())));
});
