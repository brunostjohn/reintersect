import type { ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "#schema/modelDetails";
import { Effect, Option } from "effect";
import { GenericError } from "#errors/index";
import { UserModelCredentialsProvider } from "./context";

export interface ValidateModelSelectionOptions {
  readonly modelProvider: ModelProvider;
  readonly userId: string;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
}

/**
 * Both the chat request path and the generation worker must agree on whether a member may use a
 * model at the effort they asked for. They validate separately — the worker runs long after the
 * request, so credentials can be revoked in between — but they share this one definition.
 *
 * Returns the effort to hand the adapter: the providers expose `xhigh` rather than `max`.
 */
export const validateModelSelection = Effect.fn(
  "UserModelCredentialsProvider.validateModelSelection",
)(function* ({ modelProvider, userId, modelId, reasoningEffort }: ValidateModelSelectionOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const credentials = yield* umc
    .getCredentials({ credentialsType: modelProvider, userId })
    .pipe(
      Effect.mapError(
        (error) => new GenericError({ message: "Failed to get credentials", cause: error }),
      ),
    );

  if (Option.isNone(credentials)) {
    return yield* Effect.fail(new GenericError({ message: "No credentials found" }));
  }

  const { reasoningEfforts } = yield* umc.listModels(modelProvider, credentials.value).pipe(
    Effect.mapError(
      (error) => new GenericError({ message: "Failed to list models", cause: error }),
    ),
    Effect.andThen((models) => Option.fromNullable(models.find((model) => model.id === modelId))),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new GenericError({ message: "Model not found" })),
    ),
  );

  if (reasoningEffort && !reasoningEfforts) {
    return yield* Effect.fail(
      new GenericError({ message: "Model does not support reasoning efforts" }),
    );
  }

  if (!reasoningEffort && reasoningEfforts) {
    return yield* Effect.fail(new GenericError({ message: "Reasoning effort is required" }));
  }

  if (reasoningEffort && reasoningEfforts && !reasoningEfforts.includes(reasoningEffort)) {
    return yield* Effect.fail(new GenericError({ message: "Invalid reasoning effort" }));
  }

  return { reasoningEffortToUse: reasoningEffort === "max" ? "xhigh" : reasoningEffort } as const;
});
