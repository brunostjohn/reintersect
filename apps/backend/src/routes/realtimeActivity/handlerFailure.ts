import { Cause, Effect } from "effect";

export const logRealtimeActivityHandlerFailure = (message: string, cause: Cause.Cause<unknown>) =>
  Effect.logError(message, { cause }).pipe(Effect.unless(() => Cause.isInterruptedOnly(cause)));
