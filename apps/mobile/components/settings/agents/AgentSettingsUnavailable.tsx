import { m } from "@reintersect/copy/messages";
import { View } from "react-native";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsCard, SettingsScaffold } from "@/components/settings/SettingsScaffold";

export const AgentSettingsUnavailable = ({ title }: { title: string }) => (
  <SettingsScaffold title={title}>
    <View className="h-8" />
    <SettingsCard>
      <SettingsMessageRow title={m.settings_agents_unavailable()} />
    </SettingsCard>
  </SettingsScaffold>
);
