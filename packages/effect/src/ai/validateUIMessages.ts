import type { InferUIMessageData, InferUIMessageTools } from "#types/ai";
import { TypeValidationError } from "@ai-sdk/provider";
import {
  type FlexibleSchema,
  type Tool,
  type UIMessage,
  validateUIMessages as validateUIMessagesAi,
} from "ai";
import { Array, Effect, Match, Option, pipe, Schema } from "effect";
import { AIValidationErrorCause, AiGenerationError } from "#errors/index";

export const validateUIMessages = <UI_MESSAGE extends UIMessage>({
  messages,
  metadataSchema,
  dataSchemas,
  tools,
}: {
  messages: unknown;
  metadataSchema?: FlexibleSchema<UIMessage["metadata"]>;
  dataSchemas?: {
    [NAME in keyof InferUIMessageData<UI_MESSAGE> & string]?: FlexibleSchema<
      InferUIMessageData<UI_MESSAGE>[NAME]
    >;
  };
  tools?: {
    [NAME in keyof InferUIMessageTools<UI_MESSAGE> & string]?: Tool<
      InferUIMessageTools<UI_MESSAGE>[NAME]["input"],
      InferUIMessageTools<UI_MESSAGE>[NAME]["output"]
    >;
  };
}) =>
  Effect.tryPromise({
    try: async () => {
      const validated = await validateUIMessagesAi<UI_MESSAGE>({
        messages,
        metadataSchema,
        dataSchemas,
        tools,
      });
      const emptyIndex = validated.findIndex(({ parts }) => parts.length === 0);

      if (emptyIndex !== -1) {
        throw new TypeValidationError({
          value: [],
          cause: [
            { message: "Message must contain at least one part", path: [emptyIndex, "parts"] },
          ],
        });
      }

      return validated;
    },
    catch: (error) =>
      new AiGenerationError({
        cause: new AIValidationErrorCause({
          originalError: Option.some(error),
          message: "Invalid UI messages",
        }),
      }),
  });

export const VALIDATION_ISSUE_LIMIT = 5;
export const VALIDATION_ISSUE_CHAR_LIMIT = 200;

const ValidationIssue = Schema.Struct({
  code: Schema.optional(Schema.String),
  path: Schema.optional(Schema.Array(Schema.Union(Schema.String, Schema.Number))),
});

type ValidationIssue = Schema.Schema.Type<typeof ValidationIssue>;

const ValidationIssues = Schema.Array(ValidationIssue);

const ValidatedField = Schema.Struct({ context: Schema.Struct({ field: Schema.String }) });

const NestedIssues = Schema.transform(
  Schema.Struct({ cause: Schema.Struct({ issues: ValidationIssues }) }),
  ValidationIssues,
  {
    strict: true,
    decode: ({ cause }) => cause.issues,
    encode: (issues) => ({ cause: { issues } }),
  },
);

const DirectIssues = Schema.transform(
  Schema.Struct({ cause: ValidationIssues }),
  ValidationIssues,
  {
    strict: true,
    decode: ({ cause }) => cause,
    encode: (cause) => ({ cause }),
  },
);

const ErrorIssues = Schema.Union(NestedIssues, DirectIssues);

const issuePath = ({ code, path }: ValidationIssue) =>
  `${code ?? "invalid"}: ${(path ?? []).join(".")}`.slice(0, VALIDATION_ISSUE_CHAR_LIMIT);

const issuesOf = (error: unknown) =>
  Schema.decodeUnknownOption(ErrorIssues)(error).pipe(
    Option.getOrElse((): ReadonlyArray<ValidationIssue> => []),
  );

export const validationIssues = (failure: AiGenerationError) => {
  const error = Match.value(failure.cause).pipe(
    Match.tag("AIValidationErrorCause", ({ originalError }) =>
      Option.getOrUndefined(originalError),
    ),
    Match.orElse((): unknown => undefined),
  );

  return {
    field: Schema.decodeUnknownOption(ValidatedField)(error).pipe(
      Option.map(({ context }) => context.field),
      Option.getOrUndefined,
    ),
    issues: pipe(issuesOf(error), Array.take(VALIDATION_ISSUE_LIMIT), Array.map(issuePath)),
  };
};
