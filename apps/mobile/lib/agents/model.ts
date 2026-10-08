import type { ConversationType } from "@reintersect/database/browser";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import {
  ConversationTypeSchema,
  ModelProviderSchema,
  ReasoningEffort as ReasoningEffortSchema,
} from "@reintersect/effect/schema";
import { captureException } from "@sentry/react-native";
import { useQuery } from "@tanstack/react-query";
import { Effect, Option, Schema } from "effect";
import * as SecureStore from "expo-secure-store";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { ModelRPCClient } from "@/lib/effect/rpc";

const getAvailableModels = Effect.flatMap(ModelRPCClient, (client) =>
  client.GetAvailableModels({}),
);

export const useAgentModels = () =>
  useQuery({
    queryKey: ["agent-models"],
    queryFn: () => ReintersectClientRuntime.runPromise(getAvailableModels),
  });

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

const preferenceKey = (userId: string, orgId: string, conversationType: ConversationType) => {
  const key = `reintersect_agent_model_${userId}_${orgId}`;
  return conversationType === "reintersect" ? key : `${key}_${conversationType}`;
};

const agentKindKey = (userId: string, orgId: string) => `reintersect_agent_kind_${userId}_${orgId}`;

const readStored = (key: string) => {
  try {
    return SecureStore.getItem(key);
  } catch (cause) {
    captureException(cause);
    return null;
  }
};

const writeStored = (key: string, value: string) => {
  try {
    SecureStore.setItem(key, value);
    return true;
  } catch (cause) {
    captureException(cause);
    return false;
  }
};

const storedPreference = ({
  userId,
  orgId,
  conversationType = "reintersect",
}: AgentPreferenceScope) =>
  userId && orgId ? readStored(preferenceKey(userId, orgId, conversationType)) : null;

export const readAgentKind = ({ userId, orgId }: AgentPreferenceScope) =>
  userId && orgId
    ? Option.getOrUndefined(
        Schema.decodeUnknownOption(ConversationTypeSchema)(readStored(agentKindKey(userId, orgId))),
      )
    : undefined;

export const saveAgentKind = (
  conversationType: ConversationType,
  { userId, orgId }: AgentPreferenceScope,
) => !!(userId && orgId) && writeStored(agentKindKey(userId, orgId), conversationType);

export const readAgentModelSelection = (
  models: readonly ModelDetails[],
  scope: AgentPreferenceScope,
): AgentModelSelection | undefined => {
  const [first] = models;
  if (!first) return undefined;
  const saved = storedPreference(scope);
  const parsed = (() => {
    try {
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  })();
  const preference = Option.getOrUndefined(
    Schema.decodeUnknownOption(AgentModelPreference)(parsed),
  );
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
  writeStored(
    preferenceKey(userId, orgId, conversationType),
    JSON.stringify({
      modelId: selection.model.id,
      provider: selection.model.provider,
      reasoningEffort: selection.reasoningEffort,
    }),
  );
