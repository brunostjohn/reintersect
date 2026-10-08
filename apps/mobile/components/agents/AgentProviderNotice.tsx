import type { ModelProvider } from "@reintersect/database";
import type { ConversationType } from "@reintersect/database/browser";
import type { AgentProviderBlock } from "@/hooks/agents/useAgentModelProviderGate";
import { m } from "@reintersect/copy/messages";
import { lockedModelProvider } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { agentKindName } from "@/lib/agents/agentKind";

interface AgentProviderNoticeProps {
  blockedBy: AgentProviderBlock | null;
  requiredProvider?: ModelProvider | null;
  staleProviders: readonly ModelProvider[];
  composer?: boolean;
  agent?: ConversationType;
  shared?: boolean;
}

interface NoticeCopyOptions {
  blockedBy: AgentProviderBlock;
  requiredProvider?: ModelProvider | null;
  staleProviders: readonly ModelProvider[];
  agent: ConversationType;
  agentProvider: ModelProvider | undefined;
  shared: boolean;
  noun: ReturnType<typeof useAgentNoun>;
}

export const isProviderBlocked = (blockedBy: AgentProviderBlock | null) =>
  !!blockedBy && blockedBy !== "loading";

export const providerName = (provider: ModelProvider) =>
  provider === "AnthropicClaudeCode"
    ? m.mobile_agent_provider_claude_code()
    : m.mobile_agent_provider_openai_codex();

const staleHeading = (staleProviders: readonly ModelProvider[]) => {
  const [only] = staleProviders;
  return staleProviders.length === 1 && only
    ? m.common_feedback_provider_needs_reconnecting({ provider: providerName(only) })
    : m.agents_no_provider_heading_stale_many();
};

const headingFor = (options: NoticeCopyOptions) => {
  const { blockedBy, requiredProvider, agentProvider } = options;
  if (blockedBy === "error") return m.settings_agents_providers_load_failed();
  if (blockedBy === "missingForAgent" && agentProvider)
    return m.agents_agent_gate_heading({ agent: agentKindName(options.agent) });
  if (blockedBy === "stale") return staleHeading(options.staleProviders);
  if (blockedBy === "none") return m.agents_no_provider_heading_none();
  if (requiredProvider)
    return m.agents_no_provider_heading_required({ provider: providerName(requiredProvider) });
  return m.agents_no_provider_heading_model_gap();
};

const agentGapBody = ({ agentProvider, shared, noun }: NoticeCopyOptions) => {
  if (!agentProvider) return null;
  const provider = providerName(agentProvider);
  return shared
    ? m.agents_agent_gate_body_shared({ provider })
    : m.agents_agent_gate_body_own({ provider, nounPlural: noun.lowerPlural });
};

const bodyFor = (options: NoticeCopyOptions) => {
  const { blockedBy, staleProviders, shared, noun } = options;
  if (blockedBy === "missingForAgent") return agentGapBody(options);
  if (blockedBy === "missingForModel") return m.agents_no_provider_body_model_gap();
  if (blockedBy === "stale")
    return m.circles_execute_blocked_stale({
      providers: staleProviders.map(providerName).join(", "),
      nounPlural: noun.lowerPlural,
    });
  if (blockedBy === "none" && shared) return m.agents_no_provider_body_shared();
  if (blockedBy === "none")
    return m.agents_no_provider_body_none({ nounTitlePlural: noun.titlePlural });
  return null;
};

const actionFor = ({ blockedBy, agentProvider }: NoticeCopyOptions) => {
  if (blockedBy === "stale") return m.common_actions_reconnect();
  if (blockedBy === "missingForAgent" && agentProvider)
    return m.agents_agent_gate_connect({ provider: providerName(agentProvider) });
  return m.agents_no_provider_connect_action();
};

export const AgentProviderNotice = ({
  blockedBy,
  requiredProvider,
  staleProviders,
  composer = false,
  agent = "reintersect",
  shared = false,
}: AgentProviderNoticeProps) => {
  const router = useRouter();
  const noun = useAgentNoun();
  if (!(blockedBy && isProviderBlocked(blockedBy))) return null;
  const options: NoticeCopyOptions = {
    blockedBy,
    requiredProvider,
    staleProviders,
    agent,
    agentProvider: Option.getOrUndefined(lockedModelProvider(agent)),
    shared,
    noun,
  };
  const body = bodyFor(options);
  return (
    <View
      className={
        composer
          ? "gap-1 px-4 pt-3.5 pb-1"
          : "mx-4 my-1 gap-1 rounded-[20px] bg-muted px-4 pt-3 pb-1"
      }
      style={{ borderCurve: "continuous" }}
      accessibilityRole="alert"
    >
      <Text className="font-semibold text-subhead">{headingFor(options)}</Text>
      {body ? <Text className="text-footnote text-muted-foreground">{body}</Text> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/settings/agents/providers")}
        className="min-h-11 self-start justify-center active:opacity-50"
      >
        <Text className="font-medium text-foreground text-subhead">{actionFor(options)}</Text>
      </Pressable>
    </View>
  );
};
