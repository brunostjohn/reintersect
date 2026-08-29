import { userDisplayName } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";

export const EntityId = Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(128));

export const SentenceText = Schema.Trim.pipe(Schema.nonEmptyString());

export class ToolExecutionFailedError extends Schema.TaggedError<ToolExecutionFailedError>()(
  "ToolExecutionFailedError",
  { guidance: Schema.String, message: Schema.String },
) {}

const TOOL_FAILURE_MESSAGE =
  "This tool hit an internal Reintersect error and could not complete. This is not the user's fault; you may retry once or continue without the tool.";

export const withSafeToolFailure = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.catchAll((error) =>
      Effect.logError("Agent tool failed", { cause: error }).pipe(
        Effect.zipRight(
          new ToolExecutionFailedError({
            guidance: TOOL_FAILURE_MESSAGE,
            message: TOOL_FAILURE_MESSAGE,
          }),
        ),
      ),
    ),
  );

interface DisplayNameParts {
  firstName: string | null;
  lastName: string | null;
  name?: string | null;
}

export const formatDisplayName = (user: DisplayNameParts) => userDisplayName(user, "") || null;
