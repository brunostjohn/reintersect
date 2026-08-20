import type { ValidUIMessageOptions } from "#types/index";
import { type UIMessage, validateUIMessages } from "ai";
import { Effect, ParseResult, Schema } from "effect";
import { GenericError } from "#errors/index";

/**
 * Validates a list of UI messages.
 *
 * Metadata, data parts, and generic tool call structures are only validated if
 * the corresponding schemas are provided. Otherwise, they are assumed to be
 * valid.
 */
export const ValidUIMessage = <UI_MESSAGE extends UIMessage>({
  metadataSchema,
  dataSchemas,
  tools,
}: ValidUIMessageOptions<UI_MESSAGE> = {}): Schema.Schema<UI_MESSAGE, UI_MESSAGE> =>
  Schema.declare(
    [Schema.Object],
    {
      decode: (item) => (input, parseOptions, ast) =>
        Effect.gen(function* () {
          const [validatedInput] = yield* Effect.tryPromise({
            try: () =>
              validateUIMessages<UI_MESSAGE>({
                messages: [input],
                metadataSchema,
                dataSchemas,
                tools,
              }),
            catch: (_error) => new GenericError({ message: "Invalid UI message" }),
          }).pipe(Effect.orElseSucceed(() => [null]));

          if (validatedInput === null) {
            return ParseResult.fail(new ParseResult.Type(ast, input));
          }

          return ParseResult.succeed<UI_MESSAGE>(validatedInput);
        }).pipe(Effect.flatten),
      encode: (item) => (input, parseOptions, ast) =>
        Effect.gen(function* () {
          const [validatedInput] = yield* Effect.tryPromise({
            try: () =>
              validateUIMessages<UI_MESSAGE>({
                messages: [input],
                metadataSchema,
                dataSchemas,
                tools,
              }),
            catch: (_error) => new GenericError({ message: "Invalid UI message" }),
          }).pipe(Effect.orElseSucceed(() => [null]));

          if (validatedInput === null) {
            return ParseResult.fail(new ParseResult.Type(ast, input));
          }

          return ParseResult.succeed<UI_MESSAGE>(validatedInput);
        }).pipe(Effect.flatten),
    },
    {
      title: "UI message",
      description:
        "AI SDK UI message. Parts are validated at decode time by the AI SDK, so this schema only describes the guaranteed envelope.",
      jsonSchema: {
        type: "object",
        required: ["id", "role", "parts"],
        properties: {
          id: { type: "string" },
          role: { enum: ["system", "user", "assistant"] },
          metadata: {},
          parts: {
            type: "array",
            items: {
              type: "object",
              required: ["type"],
              properties: { type: { type: "string" } },
            },
          },
        },
      },
    },
  );
