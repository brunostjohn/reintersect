import { m } from "@reintersect/copy/messages";
import { View } from "react-native";
import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { ProvidersSection } from "@/components/settings/agents/ProvidersSection";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";

export default function AgentProvidersScreen() {
  return (
    <AgentFeatureGate returnTo="/settings">
      <SettingsScaffold testID="agentProvidersScreen" title={m.settings_agents_providers_heading()}>
        <View className="h-6" />
        <ProvidersSection />
      </SettingsScaffold>
    </AgentFeatureGate>
  );
}
