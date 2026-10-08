import type { RetoolContext } from "retoolrpc";
import { Array, Cause, Effect, Option, ParseResult, pipe, Schema } from "effect";
import { WAITLIST_ERROR_CODES, WaitlistOperatorError, WaitlistUnauthenticated } from "./errors";
import { EmailAddress } from "./schemas";

const failure = (code: string, message: string) => ({
  success: false as const,
  error: { code, message },
});

const describeParseError = (error: ParseResult.ParseError) =>
  pipe(
    ParseResult.ArrayFormatter.formatErrorSync(error),
    Array.map(({ path, message }) =>
      Array.isNonEmptyReadonlyArray(path)
        ? `${Array.join(Array.map(path, String), ".")}: ${message}`
        : message,
    ),
    Array.join("; "),
  );

export const waitlistRpcResult = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  operation.pipe(
    Effect.map((data) => ({ success: true as const, data })),
    Effect.catchAllCause((cause) => {
      const failed = Cause.failureOption(cause);
      const known = Option.flatMap(failed, Option.liftPredicate(Schema.is(WaitlistOperatorError)));
      const invalid = Option.flatMap(failed, Option.liftPredicate(ParseResult.isParseError));

      if (Option.isSome(known))
        return Effect.succeed(failure(WAITLIST_ERROR_CODES[known.value._tag], known.value.message));
      if (Option.isSome(invalid))
        return Effect.succeed(
          failure("invalid_request", `Invalid request. ${describeParseError(invalid.value)}`),
        );

      return Effect.logError("Waitlist RPC failed", cause).pipe(
        Effect.as(failure("unavailable", "Waitlist service unavailable. Check the worker trace.")),
      );
    }),
  );

export const callerIdentity = (userEmail: string | undefined) =>
  Schema.decodeUnknown(EmailAddress)(userEmail).pipe(
    Effect.catchTag(
      "ParseError",
      () =>
        new WaitlistUnauthenticated({
          message: "A Retool caller email is required for waitlist changes.",
        }),
    ),
  );

interface AuthorizedRequest {
  readonly request: unknown;
  readonly context: RetoolContext;
}

export const authorizedRequest = <A, I>(
  schema: Schema.Schema<A, I>,
  { request, context }: AuthorizedRequest,
) =>
  Effect.all({
    caller: callerIdentity(context.userEmail),
    input: Schema.decodeUnknown(schema, { onExcessProperty: "error" })(request),
  });
