import type { IntegrationBlockDefinition } from "./types";
import { Clock, Duration, Effect, Option } from "effect";

export const currentDate = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis));

export const staleAfterFrom = (now: Date, definition: IntegrationBlockDefinition) =>
  Option.map(
    Option.fromNullable(definition.staleAfter),
    (seconds) => new Date(now.getTime() + Duration.toMillis(Duration.seconds(seconds))),
  );

export const jsonBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
