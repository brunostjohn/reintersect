import {
  InsecureTokenEndpointError,
  InsufficientScopeError,
  IssuerMismatchError,
  OAuthError,
  RegistrationRejectedError,
} from "@modelcontextprotocol/client";
import { Array, Cause, Effect, Exit, Match, Option, Predicate, Runtime, Schema } from "effect";

const TRANSIENT_OAUTH_CODES: ReadonlyArray<string> = [
  "server_error",
  "temporarily_unavailable",
  "too_many_requests",
];

const SCOPE_TOKEN = /^[A-Za-z0-9._:/@+=*-]{1,100}$/u;

const SCOPE_MAX_TOKENS = 10;

const McpOAuthSdkFailureKind = Schema.Literal(
  "Blocked",
  "Insecure",
  "IssuerMismatch",
  "Rejected",
  "Unreachable",
);

export class McpOAuthSdkFailure extends Schema.TaggedError<McpOAuthSdkFailure>()(
  "McpOAuthSdkFailure",
  { kind: McpOAuthSdkFailureKind, code: Schema.optional(Schema.String) },
) {}

const failureOf = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      Predicate.isTagged("LinkBlockedError"),
      () => new McpOAuthSdkFailure({ kind: "Blocked" }),
    ),
    Match.when(
      Match.instanceOf(InsecureTokenEndpointError),
      () => new McpOAuthSdkFailure({ kind: "Insecure" }),
    ),
    Match.when(
      Match.instanceOf(IssuerMismatchError),
      () => new McpOAuthSdkFailure({ kind: "IssuerMismatch" }),
    ),
    Match.when(
      Match.instanceOf(RegistrationRejectedError),
      () => new McpOAuthSdkFailure({ kind: "Rejected" }),
    ),
    Match.when(
      Match.instanceOf(OAuthError),
      ({ code }) =>
        new McpOAuthSdkFailure({
          kind: TRANSIENT_OAUTH_CODES.includes(code) ? "Unreachable" : "Rejected",
          code,
        }),
    ),
    Match.orElse(() => new McpOAuthSdkFailure({ kind: "Unreachable" })),
  );

const hasErrorDetail = (error: TypeError) =>
  Predicate.hasProperty(error, "code") || error.cause !== undefined;

export const isProgrammingDefect = (error: unknown) =>
  (error instanceof TypeError && !hasErrorDetail(error)) || error instanceof ReferenceError;

export const callOAuthSdk = <A>(span: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (error) => new Cause.UnknownException(error) }).pipe(
    Effect.catchIf(
      ({ error }) => isProgrammingDefect(error),
      ({ error }) => Effect.die(error),
    ),
    Effect.mapError(({ error }) => failureOf(error)),
    Effect.withSpan(span),
  );

const isScopeList = (scope: string) => {
  const tokens = scope.split(" ");

  return (
    tokens.length <= SCOPE_MAX_TOKENS && Array.every(tokens, (token) => SCOPE_TOKEN.test(token))
  );
};

export const requiredScopeOf = (error: unknown) =>
  error instanceof InsufficientScopeError
    ? Option.filter(Option.fromNullable(error.requiredScope), isScopeList)
    : Option.none<string>();

export const runForSdk = <R>(runtime: Runtime.Runtime<R>) => {
  const runPromiseExit = Runtime.runPromiseExit(runtime);

  return async <A, E>(effect: Effect.Effect<A, E, R>) => {
    const exit = await runPromiseExit(effect);

    if (Exit.isSuccess(exit)) return exit.value;

    throw Cause.squash(exit.cause);
  };
};
