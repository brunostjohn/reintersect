import { Cause, Match, Option, Runtime, Schema } from "effect";
import { CodingTurnIncompleteError } from "#ai/tools/coding/errors";

export const GENERIC_STREAM_ERROR_TEXT = "An error occurred.";

const CodingActionableFailureText = Schema.parseJson(
  Schema.Struct({ error: Schema.TaggedStruct("CodingActionableError", {}) }),
);

const isCodingActionableFailure = (value: unknown): value is Error =>
  value instanceof Error &&
  Option.isSome(Schema.decodeUnknownOption(CodingActionableFailureText)(value.message));

export const streamErrorMessage = (error: unknown) => {
  const squashed = Runtime.isFiberFailure(error)
    ? Cause.squash(error[Runtime.FiberFailureCauseId])
    : error;

  return Match.value(squashed).pipe(
    Match.when(Match.instanceOf(CodingTurnIncompleteError), (incomplete) => incomplete.message),
    Match.when(isCodingActionableFailure, (actionable) => actionable.message),
    Match.orElse(() => GENERIC_STREAM_ERROR_TEXT),
  );
};
