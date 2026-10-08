import type { ProviderConnect } from "@/components/settings/agents/useProviderConnect";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { providerName } from "@/components/settings/agents/providerAccounts";
import { GroupedTextField } from "@/components/settings/GroupedRows";
import { SettingsActionRow } from "@/components/settings/SettingsControls";
import {
  SettingsCard,
  SettingsFooter,
  SettingsRowDivider,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";

export const ProviderConnectFlow = ({ connection }: { connection: ProviderConnect }) => {
  const { flow, active } = connection;
  const provider = active === null ? "" : providerName(active);

  if (flow?._tag === "Device") {
    return (
      <>
        <SettingsSectionLabel>{m.settings_agents_connect_step_enter_code()}</SettingsSectionLabel>
        <SettingsCard>
          <View className="items-center px-4 py-5">
            <Text
              selectable
              accessibilityLabel={m.settings_agents_connect_device_code_label({
                code: flow.userCode,
              })}
              className="font-[Menlo] font-semibold text-3xl tracking-widest"
            >
              {flow.userCode}
            </Text>
          </View>
          <SettingsRowDivider inset="none" />
          <SettingsActionRow
            label={m.settings_agents_connect_reopen_page()}
            onPress={() => connection.reopen(flow.verificationUrl)}
          />
          <SettingsRowDivider inset="none" />
          <SettingsActionRow
            label={m.common_actions_cancel()}
            tone="destructive"
            onPress={connection.cancel}
          />
        </SettingsCard>
        <SettingsFooter>{m.settings_agents_connect_enter_code_next_page()}</SettingsFooter>
      </>
    );
  }

  if (flow?._tag === "Paste") {
    const deadPage = flow.callback === "DeadLoopback";
    const grantLabel = deadPage
      ? m.settings_agents_connect_page_address_label()
      : m.settings_agents_connect_authorization_code_label();
    return (
      <>
        <SettingsSectionLabel>{grantLabel}</SettingsSectionLabel>
        <SettingsCard>
          <GroupedTextField
            testID="agentProviderGrantInput"
            clearButtonMode="while-editing"
            value={connection.grant}
            onChangeText={connection.setGrant}
            editable={!connection.completing}
            placeholder={grantLabel}
            accessibilityLabel={grantLabel}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => void connection.submitGrant()}
          />
          <SettingsRowDivider inset="none" />
          <SettingsActionRow
            label={m.settings_agents_connect_paste_from_clipboard()}
            disabled={connection.completing}
            onPress={connection.pasteGrant}
          />
          <SettingsRowDivider inset="none" />
          <SettingsActionRow
            label={
              connection.completing
                ? m.settings_agents_connect_connecting()
                : m.settings_agents_connect_title({ provider })
            }
            disabled={!connection.grant.trim() || connection.busy}
            onPress={() => void connection.submitGrant()}
          />
          <SettingsRowDivider inset="none" />
          <SettingsActionRow
            label={m.common_actions_cancel()}
            tone="destructive"
            disabled={connection.completing}
            onPress={connection.cancel}
          />
        </SettingsCard>
        <SettingsFooter>
          {deadPage
            ? m.settings_agents_connect_dead_page_hint()
            : m.settings_agents_connect_authorize_code({ provider })}
        </SettingsFooter>
      </>
    );
  }

  return null;
};
