import type { UIMessage } from "ai";
import { convertToModelMessages as convertToModelMessagesAi } from "ai";
import { Effect, Option } from "effect";
import { AIValidationErrorCause, AiGenerationError } from "#errors/index";

export const convertToModelMessages = (messages: UIMessage[]) =>
  Effect.tryPromise({
    try: () => convertToModelMessagesAi(messages),
    catch: (error) =>
      new AiGenerationError({
        cause: new AIValidationErrorCause({
          originalError: Option.some(error),
          message: "Failed to convert UI messages to model messages",
        }),
      }),
  });
