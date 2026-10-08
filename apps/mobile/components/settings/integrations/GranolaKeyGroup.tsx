import { m } from "@reintersect/copy/messages";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedTextField } from "@/components/settings/GroupedRows";
import { SettingsItem } from "@/components/settings/SettingsItem";

// i18n-ignore: Granola key prefix
const GRANOLA_KEY_PREFIX = "grn_";

export interface GranolaKeyGroupProps {
  value: string;
  onChangeText: (value: string) => void;
  verifying: boolean;
  onVerify: () => void;
}

export const GranolaKeyGroup = ({
  value,
  onChangeText,
  verifying,
  onVerify,
}: GranolaKeyGroupProps) => {
  const canVerify = value.trim().length > 0 && !verifying;

  return (
    <InsetGroup
      header={m.settings_workspace_granola_key_label()}
      footer={m.settings_workspace_granola_key_hint()}
    >
      <GroupedTextField
        testID="workspaceGranolaKeyInput"
        value={value}
        onChangeText={onChangeText}
        accessibilityLabel={m.settings_workspace_granola_key_label()}
        placeholder={GRANOLA_KEY_PREFIX}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        textContentType="oneTimeCode"
        editable={!verifying}
        returnKeyType="done"
        onSubmitEditing={onVerify}
        separator
      />
      <SettingsItem
        title={
          verifying
            ? m.settings_workspace_granola_checking()
            : m.settings_workspace_granola_verify_key()
        }
        tone={canVerify ? "label" : "secondary"}
        separator={false}
        onPress={canVerify ? onVerify : undefined}
      />
    </InsetGroup>
  );
};
