import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { GroupedCheckRow } from "@/components/settings/GroupedRows";
import { SettingsValueRow } from "@/components/settings/SettingsControls";
import { SettingsField } from "@/components/settings/SettingsField";
import {
  SettingsCard,
  SettingsFooter,
  SettingsRowDivider,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { useTheme } from "@/hooks/useTheme";
import { auth } from "@/lib/auth";
import { showToast } from "@/lib/toast";

type Expiry = "Never" | "30" | "90" | "365";
type Access = "read" | "readWrite";

interface ApiKeyCreateFormProps {
  onCreated: (secret: string) => void;
  onCancel: () => void;
  onPendingChange: (pending: boolean) => void;
}

const EXPIRY_OPTIONS: readonly Expiry[] = ["Never", "30", "90", "365"];

export const ApiKeyCreateForm = ({
  onCreated,
  onCancel,
  onPendingChange,
}: ApiKeyCreateFormProps) => {
  const theme = useTheme();
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState<Expiry>("90");
  const [access, setAccess] = useState<Access>("read");
  const [creating, setCreating] = useState(false);
  const trimmed = name.trim();

  const create = async () => {
    if (trimmed.length === 0 || trimmed.length > 32 || creating) return;
    setCreating(true);
    onPendingChange(true);
    try {
      const result = await auth.apiKey.create({
        expiresIn: expiry === "Never" ? null : Number(expiry) * 24 * 60 * 60,
        metadata: { access },
        name: trimmed,
        prefix: "rei_",
      });
      if (result.error || !result.data?.key) {
        showToast({ kind: "error", title: m.settings_user_api_keys_create_failed() });
        return;
      }
      onCreated(result.data.key);
    } catch {
      showToast({ kind: "error", title: m.settings_user_api_keys_create_failed() });
    } finally {
      setCreating(false);
      onPendingChange(false);
    }
  };

  return (
    <>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button disabled={creating} onPress={onCancel}>
          {m.common_actions_cancel()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          variant={trimmed && !creating ? "prominent" : "plain"}
          tintColor={trimmed && !creating ? theme.brand : theme.tertiary}
          disabled={!trimmed || creating}
          accessibilityLabel={m.settings_user_api_keys_create_key()}
          onPress={() => void create()}
        >
          {m.settings_user_api_keys_create_key()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <SettingsSectionLabel>{m.settings_user_api_keys_create_title()}</SettingsSectionLabel>
      <SettingsField
        testID="apiKeyNameInput"
        containerClassName="mt-0"
        clearButtonMode="while-editing"
        label={m.settings_user_api_keys_column_name()}
        description={m.settings_user_api_keys_name_description()}
        value={name}
        onChangeText={setName}
        maxLength={32}
        placeholder={m.settings_user_api_keys_name_placeholder()}
        autoCapitalize="sentences"
        autoCorrect={false}
        autoFocus
        editable={!creating}
        returnKeyType="done"
        onSubmitEditing={() => void create()}
      />

      <View className="h-6" />
      <SettingsCard>
        <SettingsValueRow
          testID="apiKeyExpiryRow"
          label={m.settings_user_api_keys_expiry()}
          description={m.settings_user_api_keys_expiry_description()}
          value={expiry}
          options={EXPIRY_OPTIONS.map((option) => ({
            value: option,
            label:
              option === "Never"
                ? m.settings_user_api_keys_expiry_never()
                : m.common_time_days_plain({ days: Number(option) }),
          }))}
          onChange={setExpiry}
        />
      </SettingsCard>

      <SettingsSectionLabel>{m.common_labels_access()}</SettingsSectionLabel>
      <SettingsCard>
        <GroupedCheckRow
          title={m.common_labels_read_only()}
          subtitle={m.settings_user_api_keys_read_only_description()}
          selected={access === "read"}
          onPress={() => setAccess("read")}
        />
        <SettingsRowDivider inset="none" />
        <GroupedCheckRow
          title={m.common_labels_read_and_write()}
          subtitle={m.settings_user_api_keys_read_write_description()}
          selected={access === "readWrite"}
          onPress={() => setAccess("readWrite")}
        />
      </SettingsCard>
      <SettingsFooter>{m.settings_user_api_keys_access_description()}</SettingsFooter>
    </>
  );
};
