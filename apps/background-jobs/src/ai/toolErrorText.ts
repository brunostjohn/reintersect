import { InvalidToolInputError } from "ai";
import { Array, Cause, Match, Option, Runtime, Schema, String } from "effect";
import { CodingTurnIncompleteError } from "#ai/tools/coding/errors";

export const GENERIC_STREAM_ERROR_TEXT = "An error occurred.";

const SCHEMA_ISSUE_MAX_CHARS = 600;

const UNREADABLE_INPUT_TEXT = "The arguments did not match this tool's schema.";

const ToolFailureText = Schema.parseJson(
  Schema.Struct({
    error: Schema.Struct({
      _tag: Schema.String,
      guidance: Schema.optional(Schema.String),
      message: Schema.optional(Schema.String),
    }),
  }),
);

const ToolInputIssues = Schema.Struct({
  cause: Schema.Struct({
    cause: Schema.Array(
      Schema.Struct({
        message: Schema.String,
        path: Schema.optional(Schema.Array(Schema.Union(Schema.String, Schema.Number))),
      }),
    ),
  }),
});

const toolFailureText = (error: unknown) =>
  error instanceof Error
    ? Schema.decodeUnknownOption(ToolFailureText)(error.message).pipe(
        Option.map(({ error: failure }) =>
          failure._tag === "CodingActionableError"
            ? error.message
            : (failure.guidance ?? failure.message ?? GENERIC_STREAM_ERROR_TEXT),
        ),
      )
    : Option.none<string>();

interface SchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<string | number>;
}

const issueLine = ({ message, path }: SchemaIssue) =>
  path === undefined || path.length === 0 ? message : `${path.join(".")}: ${message}`;

const invalidInputText = (error: InvalidToolInputError) => {
  const issues = Schema.decodeUnknownOption(ToolInputIssues)(error).pipe(
    Option.map(({ cause }) => Array.join(Array.map(cause.cause, issueLine), "; ")),
    Option.filter(String.isNonEmpty),
    Option.map((text) =>
      text.length > SCHEMA_ISSUE_MAX_CHARS ? `${text.slice(0, SCHEMA_ISSUE_MAX_CHARS)}...` : text,
    ),
    Option.getOrElse(() => UNREADABLE_INPUT_TEXT),
  );

  return `Invalid input for ${error.toolName}. ${issues}`;
};

export const streamErrorMessage = (error: unknown) => {
  const squashed = Runtime.isFiberFailure(error)
    ? Cause.squash(error[Runtime.FiberFailureCauseId])
    : error;

  return Match.value(squashed).pipe(
    Match.when(Match.instanceOf(CodingTurnIncompleteError), (incomplete) => incomplete.message),
    Match.when(InvalidToolInputError.isInstance, invalidInputText),
    Match.orElse((value) =>
      Option.getOrElse(toolFailureText(value), () => GENERIC_STREAM_ERROR_TEXT),
    ),
  );
};
