import { Duration, Schema } from "effect";

export const TimeInputSourceSchema = Schema.Literal("preset", "typed");

export type TimeInputSource = typeof TimeInputSourceSchema.Type;

export interface FutureWithinOptions {
  readonly until: number;
  readonly now: number;
  readonly max: Duration.DurationInput;
}

export const isFutureWithin = ({ until, now, max }: FutureWithinOptions) =>
  until > now && until - now <= Duration.toMillis(max);
