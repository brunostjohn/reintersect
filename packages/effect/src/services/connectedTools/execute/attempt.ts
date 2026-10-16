import type { ComposioToolRef, ConnectedToolActor } from "#services/connectedTools/types";
import type { ComposioRawResponse, ComposioTarget } from "./types";
import { Duration, Effect, Match, Option, Schedule } from "effect";
import { publicToolkitSlug } from "#schema/integrations";
import { ComposioExecuteClient } from "./client";
import { ComposioUpstreamBusyError } from "./errors";
import {
  accountGoneMessage,
  failedOutcome,
  isAuthStatus,
  isBusyStatus,
  requestFailureMessage,
  succeededOutcome,
  upstreamFailureMessage,
  upstreamFailureOf,
} from "./failures";
import { reportConnectionFailure } from "./health";

const READ_RETRY = Schedule.exponential(Duration.millis(200)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

export interface ComposioRunOptions {
  readonly ref: ComposioToolRef;
  readonly actor: ConnectedToolActor;
  readonly target: ComposioTarget;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly timeout: Duration.Duration;
}

const busyOrResponse = (slug: string, response: ComposioRawResponse) => {
  const { status, message } = upstreamFailureOf(response);

  return Option.match(
    Option.filter(status, (code) => !response.successful && isBusyStatus(code)),
    {
      onNone: () => Effect.succeed(response),
      onSome: (code) => Effect.fail(new ComposioUpstreamBusyError({ slug, status: code, message })),
    },
  );
};

const settleResponse = Effect.fn("connectedTools.execute.settleComposioResponse")(function* (
  options: ComposioRunOptions,
  response: ComposioRawResponse,
) {
  if (response.successful) return succeededOutcome(response.data);

  const failure = upstreamFailureOf(response);

  yield* Option.match(Option.filter(failure.status, isAuthStatus), {
    onNone: () => Effect.void,
    onSome: (code) =>
      reportConnectionFailure({
        ...options,
        reason: code === 401 ? "unauthorized" : "forbidden",
      }),
  });

  return failedOutcome(
    response.data,
    upstreamFailureMessage(publicToolkitSlug(options.ref.toolkit), failure),
  );
});

export const runComposioAttempts = Effect.fn("connectedTools.execute.composioAttempts")(function* (
  options: ComposioRunOptions,
  version: string,
) {
  const client = yield* ComposioExecuteClient;

  const { ref, target } = options;

  yield* Effect.annotateCurrentSpan({
    "connected_tools.slug": ref.slug,
    "connected_tools.version": version,
    "connected_tools.scope": target.scope,
  });

  return yield* client
    .execute({
      slug: ref.slug,
      version,
      userId: target.userId,
      connectedAccountId: target.connectedAccountId,
      arguments: options.arguments,
      timeout: options.timeout,
    })
    .pipe(
      Effect.flatMap((raw) => busyOrResponse(ref.slug, raw)),
      Effect.retry({
        schedule: READ_RETRY,
        while: (error) =>
          ref.readOnly &&
          Match.value(error).pipe(
            Match.tag("ComposioUpstreamBusyError", () => true),
            Match.tag(
              "ComposioRequestError",
              ({ reason }) => reason === "unavailable" || reason === "rate-limited",
            ),
            Match.orElse(() => false),
          ),
      }),
      Effect.catchTags({
        ComposioUpstreamBusyError: ({ status, message }) =>
          Effect.succeed<ComposioRawResponse>({
            successful: false,
            data: { status_code: status, message },
            error: message,
          }),
      }),
      Effect.flatMap((response) => settleResponse(options, response)),
      Effect.catchTags({
        ComposioRequestError: (error) =>
          Effect.succeed(
            failedOutcome(
              null,
              requestFailureMessage({
                error,
                readOnly: ref.readOnly,
                app: publicToolkitSlug(ref.toolkit),
              }),
            ),
          ),
      }),
    );
});

export const accountGoneOutcome = Effect.fn("connectedTools.execute.composioAccountGone")(
  function* (options: ComposioRunOptions) {
    yield* reportConnectionFailure({ ...options, reason: "missing" });

    return failedOutcome(null, accountGoneMessage(publicToolkitSlug(options.ref.toolkit)));
  },
);
