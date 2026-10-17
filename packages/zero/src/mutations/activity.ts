import { UlidSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const maxActivityId = (current: string | null | undefined, candidate: string) => {
  if (!Schema.is(UlidSchema)(candidate)) return current;
  if (current === null || current === undefined) return candidate;
  if (!Schema.is(UlidSchema)(current)) return candidate;

  return current > candidate ? current : candidate;
};

export const advancesActivity = (current: string | null | undefined, candidate: string) =>
  maxActivityId(current, candidate) !== current;
