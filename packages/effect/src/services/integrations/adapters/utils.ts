import type { HttpBodyError } from "@effect/platform/HttpBody";
import type { RequestError, ResponseError } from "@effect/platform/HttpClientError";
import type { ConfigError } from "effect/ConfigError";
import type { ParseError } from "effect/ParseResult";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import { Clock, Config, Duration, Effect, Match, Option, ParseResult, Redacted } from "effect";
import {
  IntegrationAdapterError,
  IntegrationAdapterMisconfiguredCause,
  IntegrationFailedToExecuteRequestCause,
  IntegrationFailedToParseTokenResponseCause,
  IntegrationGraphqlRejectedCause,
  IntegrationMissingCodeCause,
  IntegrationProviderRejectedGrantCause,
  IntegrationStateMismatchCause,
} from "#errors/index";
import { projectConfigFailure, projectRequestFailure } from "#utils/safeErrorProjection";

const adapterFailure = (cause: typeof IntegrationAdapterError.Type.cause) =>
  new IntegrationAdapterError({ cause });

export const wrapRequestEffectErrors = <A, R>(
  effect: Effect.Effect<A, ParseError | RequestError | ResponseError | HttpBodyError, R>,
) =>
  effect.pipe(
    Effect.catchTags({
      ParseError: (e) =>
        Effect.logWarning("An integration response did not match its schema", {
          issues: ParseResult.ArrayFormatter.formatErrorSync(e).map(
            (issue) => `${issue.path.join(".")}: ${issue._tag}`,
          ),
        }).pipe(
          Effect.andThen(
            Effect.fail(
              adapterFailure(
                new IntegrationFailedToParseTokenResponseCause({
                  originalError: Option.some(projectRequestFailure(e)),
                }),
              ),
            ),
          ),
        ),
      RequestError: (e) =>
        Effect.fail(
          adapterFailure(
            new IntegrationFailedToExecuteRequestCause({
              originalError: Option.some(projectRequestFailure(e)),
            }),
          ),
        ),
      ResponseError: (e) =>
        Effect.fail(
          adapterFailure(
            new IntegrationFailedToExecuteRequestCause({
              originalError: Option.some(projectRequestFailure(e)),
              status: e.response.status,
            }),
          ),
        ),
      HttpBodyError: (e) =>
        Effect.fail(
          adapterFailure(
            new IntegrationFailedToExecuteRequestCause({
              originalError: Option.some(projectRequestFailure(e)),
            }),
          ),
        ),
    }),
  );

export const wrapConfigErrors = <A, E, R>(effect: Effect.Effect<A, E | ConfigError, R>) =>
  effect.pipe(
    Effect.catchTag("ConfigError", (e) =>
      Effect.fail(
        adapterFailure(
          new IntegrationAdapterMisconfiguredCause({
            originalError: Option.some(projectConfigFailure(e)),
          }),
        ),
      ),
    ),
  );

export const readOAuthClient = (clientIdKey: string, clientSecretKey: string) =>
  Effect.all({
    clientId: Config.string(clientIdKey),
    clientSecret: Config.redacted(clientSecretKey).pipe(Effect.map(Redacted.value)),
  }).pipe(wrapConfigErrors);

export const rejectedGrant = (reason: string) =>
  adapterFailure(
    new IntegrationProviderRejectedGrantCause({ originalError: Option.some(new Error(reason)) }),
  );

export const graphqlRejected = (operation: string, messages: ReadonlyArray<string>) =>
  adapterFailure(
    new IntegrationGraphqlRejectedCause({ operation, messages, originalError: Option.none() }),
  );

const UNAUTHENTICATED_REJECTION = /not authenticated|authentication required|invalid token/iu;

const UNAUTHENTICATED_STATUS = 401;

export const isUnauthenticatedRejection = (error: IntegrationAdapterError) =>
  Match.value(error.cause).pipe(
    Match.tag("IntegrationGraphqlRejectedCause", ({ messages }) =>
      messages.some((message) => UNAUTHENTICATED_REJECTION.test(message)),
    ),
    Match.tag(
      "IntegrationFailedToExecuteRequestCause",
      ({ status }) => status === UNAUTHENTICATED_STATUS,
    ),
    Match.orElse(() => false),
  );

export interface ValidateGrantOptions {
  readonly grant: AuthorizationGrant;
  readonly storedState: string;
}

export const validateGrant = Effect.fn("integrations.adapters.validateGrant")(function* ({
  grant,
  storedState,
}: ValidateGrantOptions) {
  if (Option.isSome(grant.error)) return yield* rejectedGrant(grant.error.value);

  if (!Option.exists(grant.state, (state) => state === storedState)) {
    return yield* adapterFailure(
      new IntegrationStateMismatchCause({ originalError: Option.none() }),
    );
  }

  return yield* Option.match(grant.code, {
    onNone: () =>
      Effect.fail(
        adapterFailure(new IntegrationMissingCodeCause({ originalError: Option.none() })),
      ),
    onSome: Effect.succeed,
  });
});

export const expiryFromSeconds = (seconds: number | undefined, now: number) =>
  seconds === undefined ? null : new Date(now + seconds * 1000);

interface RefreshDueOptions {
  readonly expiresAt: Date | null;
  readonly refreshToken: string;
  readonly margin: Duration.Duration;
  readonly horizon: Duration.Duration | undefined;
}

export const isRefreshDue = Effect.fn("integrations.adapters.isRefreshDue")(function* ({
  expiresAt,
  refreshToken,
  margin,
  horizon,
}: RefreshDueOptions) {
  if (refreshToken.length === 0) return false;

  const now = yield* Clock.currentTimeMillis;
  const threshold = Duration.max(margin, horizon ?? Duration.zero);

  return expiresAt === null || expiresAt.getTime() <= now + Duration.toMillis(threshold);
});
