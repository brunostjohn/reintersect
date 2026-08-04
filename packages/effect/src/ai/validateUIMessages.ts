import type { InferUIMessageData, InferUIMessageTools } from "#types/ai";
import {
  type FlexibleSchema,
  type Tool,
  type UIMessage,
  validateUIMessages as validateUIMessagesAi,
} from "ai";
import { Effect, Option } from "effect";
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
    try: () => validateUIMessagesAi<UI_MESSAGE>({ messages, metadataSchema, dataSchemas, tools }),
    catch: (error) =>
      new AiGenerationError({
        cause: new AIValidationErrorCause({
          originalError: Option.some(error),
          message: "Invalid UI messages",
        }),
      }),
  });
