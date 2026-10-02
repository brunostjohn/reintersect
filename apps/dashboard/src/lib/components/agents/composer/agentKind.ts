import type { ConversationType } from "@reintersect/database/browser";
import type { Component } from "svelte";
import type { AgentAvailabilityByKind } from "$lib/preferences/types";
import type { HarnessKind, ModelProvider } from "./types";
import { HARNESS_MODEL_PROVIDER } from "@reintersect/effect/schema";
import { ReintersectMark } from "@reintersect/ui";
import { Match } from "effect";
import { ClaudeIcon, OpenAIIcon } from "$lib/components/agents/icons";

export const HARNESS_KINDS = ["claudeCode", "codex"] as const satisfies readonly HarnessKind[];

export const AGENT_KINDS = [
  "reintersect",
  ...HARNESS_KINDS,
] as const satisfies readonly ConversationType[];

const AGENT_KIND_ICONS: Record<ConversationType, Component<{ class?: string }>> = {
  reintersect: ReintersectMark,
  claudeCode: ClaudeIcon,
  codex: OpenAIIcon,
};

export const agentKindName = Match.type<ConversationType>().pipe(
  Match.when("reintersect", () => "Reintersect"), // i18n-ignore: product name
  Match.when("claudeCode", () => "Claude Code"), // i18n-ignore: product name
  Match.when("codex", () => "Codex"), // i18n-ignore: product name
  Match.exhaustive,
);

export const agentKindIcon = (kind: ConversationType) => AGENT_KIND_ICONS[kind];

interface ConnectedProviders {
  readonly connected: readonly ModelProvider[];
  readonly stale: readonly ModelProvider[];
}

const providerAvailability = (
  { connected, stale }: ConnectedProviders,
  provider: ModelProvider,
) => {
  if (!connected.includes(provider)) return "connect";
  if (stale.includes(provider)) return "reconnect";

  return "ready";
};

export const agentAvailability = (providers: ConnectedProviders) =>
  ({
    reintersect: "ready",
    claudeCode: providerAvailability(providers, HARNESS_MODEL_PROVIDER.claudeCode),
    codex: providerAvailability(providers, HARNESS_MODEL_PROVIDER.codex),
  }) satisfies AgentAvailabilityByKind;

interface AgentControlOptions {
  readonly flagEnabled: boolean;
  readonly locked: boolean;
  readonly conversationId: string | undefined;
  readonly conversationType: ConversationType;
}

export const agentControl = ({
  flagEnabled,
  locked,
  conversationId,
  conversationType,
}: AgentControlOptions) => {
  if (locked) return flagEnabled || conversationType !== "reintersect" ? "label" : "none";
  if (conversationId === undefined && flagEnabled) return "picker";

  return "none";
};
