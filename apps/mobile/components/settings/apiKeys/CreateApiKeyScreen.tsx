import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Stack, useRouter } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useState } from "react";
import { View } from "react-native";
import { ApiKeyCreateForm } from "@/components/settings/agents/ApiKeyCreateForm";
import { CodeBlock } from "@/components/settings/agents/CodeBlock";
import {
  SettingsCard,
  SettingsFooter,
  SettingsScaffold,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

const NewApiKeySecret = ({ secret }: { secret: string }) => (
  <View>
    <SettingsSectionLabel>{m.settings_user_api_keys_save_title()}</SettingsSectionLabel>
    <SettingsCard>
      <View className="gap-3 px-4 py-4">
        <Text className="text-sm">{m.settings_user_api_keys_save_description()}</Text>
        <CodeBlock
          testID="newApiKeySecret"
          value={secret}
          copyLabel={m.settings_user_api_keys_copy_key()}
          onCopyFailed={() =>
            showToast({ kind: "error", title: m.settings_user_api_keys_copy_failed_toast() })
          }
        />
      </View>
    </SettingsCard>
    <SettingsFooter>{m.settings_user_api_keys_secret_warning()}</SettingsFooter>
  </View>
);

export const CreateApiKeyScreen = () => {
  const theme = useTheme();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  usePreventRemove(saving, () => undefined);

  const created = (value: string) => {
    setSecret(value);
    haptics.success();
  };

  return (
    <SettingsScaffold
      title={m.settings_user_api_keys_create_title()}
      testID="createApiKeyScreen"
      backDisabled={saving}
    >
      {secret ? (
        <>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button
              variant="prominent"
              tintColor={theme.brand}
              onPress={() => router.back()}
            >
              {m.common_actions_done()}
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
          <NewApiKeySecret secret={secret} />
        </>
      ) : (
        <ApiKeyCreateForm onPendingChange={setSaving} onCreated={created} />
      )}
    </SettingsScaffold>
  );
};
