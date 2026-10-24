import type { DmModelRequest, DmModelResponse, DmTaskContext } from "./types.ts";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { Context, Effect, Option } from "effect";
import { generateObject } from "#ai";
import { ProviderNotConfiguredError } from "#circleChat/route/errors";
import { withStructuringModelRetry } from "#circleChat/route/retry";
import { STRUCTURING_MAX_OUTPUT_TOKENS } from "#circleChat/route/tier";

export const dmTaskProperties = (context: DmTaskContext) => ({
  feature: "dm_structuring",
  organization_id: context.organizationId,
  structuring_task: context.task,
  structuring_scope: context.scope,
  structuring_pass: context.pass,
  contract_version: STRUCTURING_CONTRACT_VERSION,
});

const generateWithOpenRouter = <A, I extends Record<string, unknown>>({
  route,
  context,
  prompt,
  schema,
  promptName,
  promptVersion,
  call,
}: DmModelRequest<A, I>) =>
  Effect.gen(function* () {
    if (route.provider !== "openrouter") {
      return yield* new ProviderNotConfiguredError({
        provider: route.provider,
        task: context.task,
      });
    }

    return yield* generateObject({
      model: route.model,
      prompt,
      schema,
      reasoningEffort: route.reasoning,
      maxOutputTokens: STRUCTURING_MAX_OUTPUT_TOKENS,
      observability: {
        spanName: `dm_${context.task}_${call}`,
        prompt: { name: promptName, version: promptVersion },
        properties: {
          ...dmTaskProperties(context),
          structuring_call: call,
          structuring_provider: route.provider,
          reasoning_effort: route.reasoning,
        },
      },
    }).pipe(
      withStructuringModelRetry,
      Effect.map(
        ({ value, costUsd }): DmModelResponse<A> => ({
          value: Option.some(value),
          costUsd: Option.fromNullable(costUsd),
        }),
      ),
      Effect.catchTag("MalformedOutput", () =>
        Effect.succeed<DmModelResponse<A>>({ value: Option.none(), costUsd: Option.none() }),
      ),
    );
  });

export class DmTaskModel extends Context.Reference<DmTaskModel>()(
  "@reintersect/background-jobs/dmExtras/DmTaskModel",
  {
    defaultValue: () => ({ generate: generateWithOpenRouter }),
  },
) {}
