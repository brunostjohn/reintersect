import {
  type ActorIdentitySource,
  actorIdentity,
  conversationHasByline,
  UNKNOWN_MEMBER_NAME,
  userDisplayName,
} from "@reintersect/effect/utils";
import { Effect, HashSet, Option, pipe, Schema } from "effect";

export const EntityId = Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(128));

export const SentenceText = Schema.Trim.pipe(Schema.nonEmptyString());

const ABSENT_ARGUMENTS = HashSet.make("none", "null", "unknown", "n/a", "undefined");

export const presentArgument = (value: string | null | undefined) => {
  const trimmed = value?.trim() ?? "";

  return trimmed.length === 0 || HashSet.has(ABSENT_ARGUMENTS, trimmed.toLowerCase())
    ? undefined
    : trimmed;
};

export const optionalArgument = (schema: Schema.Schema<string, string>, description: string) =>
  Schema.optionalToOptional(
    Schema.NullishOr(
      Schema.String.annotations({ description, jsonSchema: { type: "string", description } }),
    ),
    schema,
    {
      decode: (value) => Option.flatMapNullable(value, presentArgument),
      encode: (value) => value,
    },
  ).annotations({ description });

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

export const formatActorName = (actor: ActorIdentitySource) =>
  pipe(
    actorIdentity(actor).name,
    Option.liftPredicate((name) => name !== UNKNOWN_MEMBER_NAME),
    Option.getOrNull,
  );

export const formatConversationAuthor = (actor: ActorIdentitySource) =>
  conversationHasByline(actor.kind) ? formatActorName(actor) : null;
