import type { Duration } from "effect";
import { Clock, DateTime, Effect } from "effect";

export const currentDate = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis));

export const later = (window: Duration.Duration) =>
  Effect.map(DateTime.now, (now) => DateTime.toDate(DateTime.addDuration(now, window)));
