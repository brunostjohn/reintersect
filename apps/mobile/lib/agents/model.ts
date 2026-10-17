import type { ConversationType } from "@reintersect/database/browser";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import {
  ConversationTypeSchema,
  ModelProviderSchema,
  ReasoningEffort as ReasoningEffortSchema,
} from "@reintersect/effect/schema";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { Effect, Schema } from "effect";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { ModelRPCClient } from "@/lib/effect/rpc";
import { createPreferenceStore } from "@/lib/preferenceStore";

const getAvailableModels = Effect.flatMap(ModelRPCClient, (client) =>
  client.GetAvailableModels({}),
);

export const agentModelsQuery = queryOptions({
  queryKey: ["agent-models"],
  queryFn: () => ReintersectClientRuntime.runPromise(getAvailableModels),
  gcTime: Number.POSITIVE_INFINITY,
});

export const useAgentModels = () => useQuery(agentModelsQuery);

const AgentModelPreference = Schema.Struct({
  modelId: Schema.String,
  provider: ModelProviderSchema,
  reasoningEffort: Schema.optional(ReasoningEffortSchema),
});

export interface AgentModelSelection {
  model: ModelDetails;
  reasoningEffort: ReasoningEffort | undefined;
}

export interface AgentPreferenceScope {
  userId: string | undefined;
  orgId: string | undefined;
  conversationType?: ConversationType;
}

const agentModels = createPreferenceStore({
  schema: Schema.parseJson(Schema.NullOr(AgentModelPreference)),
  fallback: null,
});

const agentKinds = createPreferenceStore({
  schema: Schema.parseJson(Schema.NullOr(ConversationTypeSchema)),
  fallback: null,
});

const preferenceKey = (userId: string, orgId: string, conversationType: ConversationType) => {
  const key = `reintersect::preferences::agent-model::${userId}::${orgId}`;
  return conversationType === "reintersect" ? key : `${key}::${conversationType}`;
};

const agentKindKey = (userId: string, orgId: string) =>
  `reintersect::preferences::agent-kind::${userId}::${orgId}`;

const storedPreference = ({
  userId,
  orgId,
  conversationType = "reintersect",
}: AgentPreferenceScope) =>
  userId && orgId ? agentModels.read(preferenceKey(userId, orgId, conversationType)) : null;

export const readAgentKind = ({ userId, orgId }: AgentPreferenceScope) =>
  userId && orgId ? (agentKinds.read(agentKindKey(userId, orgId)) ?? undefined) : undefined;

export const saveAgentKind = (
  conversationType: ConversationType,
  { userId, orgId }: AgentPreferenceScope,
) => !!(userId && orgId) && agentKinds.write(agentKindKey(userId, orgId), conversationType);

export const readAgentModelSelection = (
  models: readonly ModelDetails[],
  scope: AgentPreferenceScope,
): AgentModelSelection | undefined => {
  const [first] = models;
  if (!first) return undefined;
  const preference = storedPreference(scope);
  const model =
    models.find(
      (candidate) =>
        candidate.id === preference?.modelId && candidate.provider === preference.provider,
    ) ?? first;
  const availableEfforts = model.reasoningEfforts ?? [];
  const reasoningEffort =
    preference?.reasoningEffort && availableEfforts.includes(preference.reasoningEffort)
      ? preference.reasoningEffort
      : (model.defaultReasoningEffort ?? availableEfforts[0]);
  return { model, reasoningEffort };
};

export const saveAgentModelSelection = (
  selection: AgentModelSelection,
  { userId, orgId, conversationType = "reintersect" }: AgentPreferenceScope,
) =>
  !!(userId && orgId) &&
  agentModels.write(preferenceKey(userId, orgId, conversationType), {
    modelId: selection.model.id,
    provider: selection.model.provider,
    reasoningEffort: selection.reasoningEffort,
  });
