import { Option, Predicate } from "effect";

interface FailureEnvelope<E> {
  readonly _tag: "EffectQueryFailure";
  readonly failure: E;
}

const isFailureEnvelope = <E>(error: unknown): error is FailureEnvelope<E> =>
  Predicate.isRecord(error) &&
  error._tag === "EffectQueryFailure" &&
  Predicate.isRecord(error.failure) &&
  Predicate.isString(error.failure._tag);

export const rpcFailureOf = <E>(error: unknown) =>
  isFailureEnvelope<E>(error) ? Option.some(error.failure) : Option.none();
