import type { MemoryScope, MemoryScopeKind } from "@reintersect/agent-memory";
import type { MemoryProfileKindGroup } from "@reintersect/agent-memory/prompts";
import type { AiEventProperties, AiModelProvider, AiPromptRef } from "@reintersect/effect/services";
import type { MemoryRouteResolution } from "#memory/route";
import type { MemorySubscriptionRoute } from "#memory/subscriptionExtraction";
import type { MemoryBilledTo, MemorySubscriptionFallbackReason } from "#memory/types";
import { MEMORY_PIPELINE_VERSION, PROFILE_PROMPT_VERSION } from "@reintersect/agent-memory";
import { createMemoryProfilePrompt } from "@reintersect/agent-memory/prompts";
import { Effect, Option } from "effect";
import { generateText } from "#ai";
import { generateSubscriptionText } from "#ai/subscription/generateText";
import { memorySummaryModelMetadata, withMemorySummaryRetry } from "#memory/model";
import { MEMORY_SUMMARY_TIMEOUT } from "#memory/modelTimeouts";
import { MEMORY_MODEL_RETRY_POLICY_VERSION } from "#memory/observability";
import { resolveMemberProfileRoute } from "#memory/profileRoute";
import { FIXTURE_MODEL_FALLBACK, OPENROUTER_ROUTE } from "#memory/route";
import { withSubscriptionFailure } from "#memory/subscriptionExtraction";

const PROFILE_SPAN_NAME = "memory_profile_initial";

const PROFILE_PROMPT_REF = {
  name: "memory-profile",
  version: PROFILE_PROMPT_VERSION,
} satisfies AiPromptRef;

export interface GeneratedProfileSummary {
  readonly model: string;
  readonly modelProvider: AiModelProvider;
  readonly summary: string;
}

export interface ProfileSummaryOutcome {
  readonly billedTo: MemoryBilledTo;
  readonly fallbackReason: MemorySubscriptionFallbackReason | undefined;
  readonly generated: Option.Option<GeneratedProfileSummary>;
}

interface ProfileGenerationOptions {
  readonly reasoningEffort: string | undefined;
  readonly scopeKind: MemoryScopeKind;
}

const profileGenerationProperties = ({
  reasoningEffort,
  scopeKind,
}: ProfileGenerationOptions): AiEventProperties => ({
  feature: "agent-memory",
  memory_stage: "profile",
  memory_call: "initial",
  memory_scope_kind: scopeKind,
  reasoning_effort: reasoningEffort,
  pipeline_version: MEMORY_PIPELINE_VERSION,
  retry_policy_version: MEMORY_MODEL_RETRY_POLICY_VERSION,
});

const deterministicOutcome = (
  fallbackReason: MemorySubscriptionFallbackReason | undefined,
): ProfileSummaryOutcome => ({
  billedTo: "reintersect",
  fallbackReason,
  generated: Option.none(),
});

interface OpenRouterProfileSummaryOptions {
  readonly fallbackReason: MemorySubscriptionFallbackReason | undefined;
  readonly prompt: string;
  readonly scopeKind: MemoryScopeKind;
}

const openRouterProfileSummary = Effect.fn("memory.profile.openRouter")(function* ({
  fallbackReason,
  prompt,
  scopeKind,
}: OpenRouterProfileSummaryOptions) {
  const { model, reasoningEffort } = yield* memorySummaryModelMetadata;

  return yield* generateText({
    model,
    prompt,
    reasoningEffort,
    observability: {
      spanName: PROFILE_SPAN_NAME,
      prompt: PROFILE_PROMPT_REF,
      properties: profileGenerationProperties({ reasoningEffort, scopeKind }),
    },
  }).pipe(
    withMemorySummaryRetry,
    Effect.map(
      ({ text }): ProfileSummaryOutcome => ({
        billedTo: "reintersect",
        fallbackReason,
        generated: Option.some({ model, modelProvider: "OpenRouter", summary: text }),
      }),
    ),
    Effect.catchTags({
      GenerateTextError: (error) =>
        Effect.logWarning("Falling back to a deterministic memory profile", {
          message: String(error.originalError),
          scopeKind,
        }).pipe(Effect.as(deterministicOutcome(fallbackReason))),
      TimeoutException: () =>
        Effect.logWarning("The memory profile summary timed out", { scopeKind }).pipe(
          Effect.as(deterministicOutcome(fallbackReason)),
        ),
    }),
  );
});

interface SubscriptionProfileSummaryOptions {
  readonly prompt: string;
  readonly route: MemorySubscriptionRoute;
  readonly scopeKind: MemoryScopeKind;
}

const subscriptionProfileSummary = Effect.fn("memory.profile.subscription")(function* ({
  prompt,
  route,
  scopeKind,
}: SubscriptionProfileSummaryOptions) {
  const { text } = yield* generateSubscriptionText({
    instructions: undefined,
    model: route.model,
    modelProvider: route.modelProvider,
    prompt,
    promptRef: PROFILE_PROMPT_REF,
    properties: profileGenerationProperties({ reasoningEffort: route.reasoningEffort, scopeKind }),
    reasoningEffort: route.reasoningEffort,
    spanName: PROFILE_SPAN_NAME,
    timeout: MEMORY_SUMMARY_TIMEOUT,
    userId: route.userId,
  }).pipe(
    Effect.provide(route.services),
    withSubscriptionFailure({
      provider: route.modelProvider,
      startMessage: "The subscription memory profile call could not start",
      timeout: MEMORY_SUMMARY_TIMEOUT,
      timeoutMessage: "The subscription model call ran past the profile timeout",
    }),
  );

  return {
    billedTo: "member_subscription",
    fallbackReason: undefined,
    generated: Option.some({
      model: `${route.modelProvider}:${route.model.id}`,
      modelProvider: route.modelProvider,
      summary: text,
    }),
  } satisfies ProfileSummaryOutcome;
});

const profileSummaryRoute = (scope: MemoryScope) =>
  scope.kind === "member"
    ? resolveMemberProfileRoute({ scope })
    : Effect.succeed(
        Option.some<MemoryRouteResolution>({
          route: OPENROUTER_ROUTE,
          fallbackReason: undefined,
        }),
      );

export interface GenerateProfileSummaryOptions {
  readonly displayName: string;
  readonly memoriesByKind: ReadonlyArray<MemoryProfileKindGroup>;
  readonly previousSummary: string | null;
  readonly scope: MemoryScope;
}

export const generateProfileSummary = Effect.fn("memory.profile.generate")(function* ({
  displayName,
  memoriesByKind,
  previousSummary,
  scope,
}: GenerateProfileSummaryOptions) {
  const resolved = yield* profileSummaryRoute(scope);

  if (Option.isNone(resolved)) {
    yield* Effect.logInfo("Skipped the memory profile summary for a fixture model member", {
      scopeKind: scope.kind,
    });

    return deterministicOutcome(FIXTURE_MODEL_FALLBACK);
  }

  const { fallbackReason, route } = resolved.value;

  const prompt = createMemoryProfilePrompt({
    displayName,
    memoriesByKind,
    previousSummary,
    scopeKind: scope.kind,
  });

  if (route.kind === "openrouter")
    return yield* openRouterProfileSummary({ fallbackReason, prompt, scopeKind: scope.kind });

  return yield* subscriptionProfileSummary({ prompt, route, scopeKind: scope.kind }).pipe(
    Effect.catchTag("MemorySubscriptionCallFailed", ({ reason }) =>
      openRouterProfileSummary({ fallbackReason: reason, prompt, scopeKind: scope.kind }),
    ),
  );
});
