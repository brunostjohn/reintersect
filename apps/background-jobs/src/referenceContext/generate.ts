import type { OpenRouterClient } from "@effect/ai-openrouter";
import type { ReferenceKind, ReferenceProviderSlug } from "@reintersect/effect/schema";
import type { ReferenceContextPromptOptions } from "#referenceContext/types";
import { type AiObservability, withAiTrace } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { generateObject, type ReasoningEffort } from "#ai";
import {
  REFERENCE_CONTEXT_TIMEOUT,
  referenceContextModel,
  referenceContextReasoning,
} from "#referenceContext/config";
import {
  createReferenceContextPrompt,
  REFERENCE_CONTEXT_PROMPT_VERSION,
  ReferenceContextOutputSchema,
} from "#referenceContext/contextualisePrompt";

const REFERENCE_CONTEXT_PROMPT_NAME = "reference-context";

export class ReferenceContextGenerationError extends Schema.TaggedError<ReferenceContextGenerationError>()(
  "ReferenceContextGenerationError",
  {},
) {}

export class ReferenceContextTimeoutError extends Schema.TaggedError<ReferenceContextTimeoutError>()(
  "ReferenceContextTimeoutError",
  {},
) {}

export interface ReferenceContextTrace {
  readonly authorUserId: string;
  readonly kind: ReferenceKind;
  readonly organizationId: string;
  readonly postId: string;
  readonly provider: ReferenceProviderSlug;
  readonly teamId: string;
}

export interface ReferenceContextGenerationInput {
  readonly prompt: ReferenceContextPromptOptions;
  readonly trace: ReferenceContextTrace;
}

export interface GenerateReferenceContextOptions extends ReferenceContextGenerationInput {
  readonly model: string;
  readonly reasoningEffort: ReasoningEffort;
}

const toGenerationError = () => Effect.fail(new ReferenceContextGenerationError());

export const generateReferenceContext = Effect.fn("referenceContext.generate")(function* ({
  model,
  prompt,
  reasoningEffort,
  trace,
}: GenerateReferenceContextOptions) {
  const generated = yield* generateObject({
    model,
    prompt: createReferenceContextPrompt(prompt),
    schema: ReferenceContextOutputSchema,
    reasoningEffort,
    observability: {
      spanName: "reference_context",
      prompt: { name: REFERENCE_CONTEXT_PROMPT_NAME, version: REFERENCE_CONTEXT_PROMPT_VERSION },
    },
  }).pipe(
    Effect.timeout(REFERENCE_CONTEXT_TIMEOUT),
    Effect.catchTags({
      TimeoutException: () => Effect.fail(new ReferenceContextTimeoutError()),
      HttpRequestError: toGenerationError,
      HttpResponseError: toGenerationError,
      MalformedInput: toGenerationError,
      MalformedOutput: toGenerationError,
      UnknownError: toGenerationError,
    }),
    withAiTrace({
      name: "reference_context_job",
      sessionId: trace.postId,
      distinctId: trace.authorUserId,
      groups: { organization: trace.organizationId, team: trace.teamId },
      properties: {
        feature: "reference_context",
        post_id: trace.postId,
        provider: trace.provider,
        kind: trace.kind,
      },
    }),
  );

  return { costUsd: generated.costUsd, model, output: generated.value };
});

export class ReferenceContextGeneration extends Effect.Service<ReferenceContextGeneration>()(
  "@reintersect/background-jobs/ReferenceContextGeneration",
  {
    effect: Effect.gen(function* () {
      const model = yield* referenceContextModel;
      const reasoningEffort = yield* referenceContextReasoning;
      const context = yield* Effect.context<OpenRouterClient.OpenRouterClient | AiObservability>();

      return {
        generate: (input: ReferenceContextGenerationInput) =>
          generateReferenceContext({ ...input, model, reasoningEffort }).pipe(
            Effect.provide(context),
          ),
      };
    }),
  },
) {}
