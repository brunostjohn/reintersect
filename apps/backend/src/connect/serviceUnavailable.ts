import { HttpApiError } from "@effect/platform";
import { Effect } from "effect";

export const serviceUnavailable = (message: string) => (error: { readonly _tag: string }) =>
  Effect.logWarning(message, { causeTag: error._tag }).pipe(
    Effect.andThen(Effect.fail(new HttpApiError.ServiceUnavailable())),
  );
