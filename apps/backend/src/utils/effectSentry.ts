import type { Integration } from "@sentry/core";
import { Cause, Runtime } from "effect";
import { isError } from "effect/Predicate";
import { FiberFailureCauseId } from "effect/Runtime";

/**
 * Sentry integration for Effect
 *
 * @example
 * Sentry.init({
 *   dsn: "https://public@sentry.example.com/1",
 *   integrations: [effectIntegration],
 * });
 */
export const effectIntegration: Integration = {
  name: "EffectSentryIntegration",
  async preprocessEvent(event, hint, client) {
    const original = hint?.originalException;
    if (!original) return event;

    const newEvent = await client.eventFromException(extractError(original));

    return newEvent;
  },
};

/**
 * Extracts the error from a fiber failure
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const extractError = (error: any) => {
  if (!Runtime.isFiberFailure(error)) {
    return error;
  }

  const maybeCause = error[FiberFailureCauseId] as Cause.Cause<unknown>;

  if (!Cause.isCause(maybeCause)) {
    return error;
  }

  const err = Cause.map(maybeCause, (err) => {
    if (Cause.isUnknownException(err)) {
      if (!err.cause) return err;
      if (isError(err.cause)) return err.cause;
      return err;
    }

    return err;
  });

  return Cause.squash(err);
};
