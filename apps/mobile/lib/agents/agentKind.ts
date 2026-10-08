import type { ModelProvider } from "@reintersect/database";
import type { ConversationType } from "@reintersect/database/browser";
import { m } from "@reintersect/copy/messages";
import { HARNESS_MODEL_PROVIDER } from "@reintersect/effect/schema";
import { Match } from "effect";

export type HarnessKind = Exclude<ConversationType, "reintersect">;

export type AgentAvailability = "ready" | "connect" | "reconnect";

export type AgentAvailabilityByKind = Readonly<Record<ConversationType, AgentAvailability>>;

export const HARNESS_KINDS = ["claudeCode", "codex"] as const satisfies readonly HarnessKind[];

export const AGENT_KINDS = [
  "reintersect",
  ...HARNESS_KINDS,
] as const satisfies readonly ConversationType[];

export const agentKindName = Match.type<ConversationType>().pipe(
  Match.when("reintersect", () => m.common_labels_reintersect()),
  Match.when("claudeCode", () => m.mobile_agent_provider_claude_code()),
  Match.when("codex", () => m.mobile_mcp_client_codex()),
  Match.exhaustive,
);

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

interface ResolveAgentKindOptions {
  readonly remembered: ConversationType | undefined;
  readonly availability: AgentAvailabilityByKind;
}

export const resolveAgentKind = ({ remembered, availability }: ResolveAgentKindOptions) =>
  remembered !== undefined && availability[remembered] === "ready" ? remembered : "reintersect";
