import type { ComposioExecution, ComposioRawResponse } from "./types";
import { Composio as ComposioCore } from "@composio/core";
import { VercelProvider } from "@composio/vercel";
import { Config, Duration, Effect, Match, Option, Redacted, Schema } from "effect";
import { withoutIdleTimeout } from "#services/mcp/client/idleTimeout";
import {
  ComposioAccountGoneError,
  ComposioRequestError,
  ComposioToolGoneError,
  ComposioToolVersionGoneError,
} from "./errors";

const ACCOUNT_NOT_FOUND_CODE = 1803;

const FAILURE_MESSAGE_MAX_CHARS = 500;

const VERSION_MENTION = /\bversion\b/i;

const ComposioApiFailure = Schema.Struct({
  status: Schema.optional(Schema.Number),
  message: Schema.optional(Schema.String),
  error: Schema.optional(
    Schema.Struct({
      error: Schema.optional(
        Schema.Struct({
          message: Schema.optional(Schema.String),
          code: Schema.optional(Schema.Number),
        }),
      ),
    }),
  ),
});

const apiFailureOf = (error: unknown) => {
  const failure = Option.getOrElse(
    Schema.decodeUnknownOption(ComposioApiFailure)(error),
    (): typeof ComposioApiFailure.Type => ({}),
  );
  const message = failure.error?.error?.message ?? failure.message ?? "Composio gave no reason.";

  return {
    status: failure.status,
    code: failure.error?.error?.code,
    message: message.slice(0, FAILURE_MESSAGE_MAX_CHARS),
    mentionsVersion: VERSION_MENTION.test(message),
  };
};

type ApiFailure = ReturnType<typeof apiFailureOf>;

const requestError = (slug: string, failure: ApiFailure) =>
  new ComposioRequestError({
    slug,
    reason: Match.value(failure.status).pipe(
      Match.when(429, () => "rate-limited" as const),
      Match.whenOr(401, 403, () => "unauthorized" as const),
      Match.when(
        (status) => status !== undefined && status < 500,
        () => "rejected" as const,
      ),
      Match.orElse(() => "unavailable" as const),
    ),
    ...(failure.status === undefined ? {} : { status: failure.status }),
    message: failure.message,
  });

const executionFailureOf = ({ slug, version }: ComposioExecution, error: unknown) => {
  const failure = apiFailureOf(error);

  return Match.value(failure).pipe(
    Match.when({ code: ACCOUNT_NOT_FOUND_CODE }, () => new ComposioAccountGoneError({ slug })),
    Match.when(
      ({ status, mentionsVersion }) => mentionsVersion && (status === 400 || status === 404),
      () => new ComposioToolVersionGoneError({ slug, version }),
    ),
    Match.when({ status: 404 }, () => new ComposioToolGoneError({ slug })),
    Match.orElse(() => requestError(slug, failure)),
  );
};

export class ComposioExecuteClient extends Effect.Service<ComposioExecuteClient>()(
  "@reintersect/effect/connectedTools/ComposioExecuteClient",
  {
    effect: Effect.gen(function* () {
      const apiKey = yield* Config.redacted("COMPOSIO_API_KEY");

      const client = new ComposioCore({
        apiKey: Redacted.value(apiKey),
        provider: new VercelProvider(),
        allowTracking: false,
        disableVersionCheck: true,
      })
        .getClient()
        .withOptions({
          maxRetries: 0,
          fetch: withoutIdleTimeout((input: string | URL | Request, init?: RequestInit) =>
            fetch(input, init),
          ),
        });

      return {
        execute: (execution: ComposioExecution) =>
          Effect.tryPromise({
            try: (signal) =>
              client.tools.execute(
                execution.slug,
                {
                  user_id: execution.userId,
                  version: execution.version,
                  arguments: { ...execution.arguments },
                  ...Option.match(execution.connectedAccountId, {
                    onNone: () => ({}),
                    onSome: (connected_account_id) => ({ connected_account_id }),
                  }),
                },
                { signal, timeout: Duration.toMillis(execution.timeout) },
              ),
            catch: (error) => executionFailureOf(execution, error),
          }).pipe(
            Effect.map(
              ({ successful, data, error }): ComposioRawResponse => ({ successful, data, error }),
            ),
            Effect.withSpan("connectedTools.composio.execute", {
              attributes: { "connected_tools.slug": execution.slug },
            }),
          ),
        currentVersion: (slug: string) =>
          Effect.tryPromise({
            try: (signal) => client.tools.retrieve(slug, undefined, { signal }),
            catch: apiFailureOf,
          }).pipe(
            Effect.map(({ version }) => Option.some(version)),
            Effect.catchIf(
              ({ status }) => status === 404,
              () => Effect.succeed(Option.none<string>()),
            ),
            Effect.mapError((failure) => requestError(slug, failure)),
            Effect.withSpan("connectedTools.composio.currentVersion", {
              attributes: { "connected_tools.slug": slug },
            }),
          ),
      };
    }),
  },
) {}
