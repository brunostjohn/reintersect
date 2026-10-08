import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Stack } from "expo-router";
import { useState } from "react";
import { SettingsField } from "@/components/settings/SettingsField";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useTheme } from "@/hooks/useTheme";

interface EnvironmentVariableEditorProps {
  currentKey?: string;
  workspace: boolean;
  existingKeys: readonly string[];
  failure: string | null;
  onClose: () => void;
  onSave: (input: { key: string; replacementValue?: string }) => void;
  pending: boolean;
}

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VALUE_LIMIT = 32 * 1024;

interface NameValidationOptions {
  name: string;
  duplicate: boolean;
}

const nameValidation = ({ name, duplicate }: NameValidationOptions) => {
  if (!name) return m.settings_agents_env_var_validation_name_required();
  if (name.length > 128) return m.settings_agents_env_var_validation_name_too_long();
  if (!KEY_PATTERN.test(name)) return m.settings_agents_env_var_validation_name_pattern();
  if (duplicate) return m.settings_agents_env_var_validation_name_duplicate();
  return null;
};

interface ValueValidationOptions {
  value: string;
  creating: boolean;
}

const valueValidation = ({ value, creating }: ValueValidationOptions) => {
  if (creating && !value) return m.settings_agents_env_var_validation_value_required();
  if (value.length > VALUE_LIMIT) return m.settings_agents_env_var_validation_value_too_large();
  return null;
};

export const EnvironmentVariableEditor = ({
  currentKey,
  workspace,
  existingKeys,
  failure,
  onClose,
  onSave,
  pending,
}: EnvironmentVariableEditorProps) => {
  const agentNoun = useAgentNoun();
  const theme = useTheme();
  const [key, setKey] = useState(currentKey ?? "");
  const [value, setValue] = useState("");
  const creating = currentKey === undefined;
  const valueLabel = creating
    ? m.settings_agents_env_var_dialog_value_label()
    : m.settings_agents_env_var_dialog_replacement_value_label();
  const normalizedKey = key.trim();
  const duplicate = existingKeys.some(
    (existing) => existing === normalizedKey && existing !== currentKey,
  );
  const nameError = nameValidation({ duplicate, name: normalizedKey });
  const valueError = valueValidation({ creating, value });
  const valueHint = workspace
    ? m.mobile_settings_env_var_workspace_value_hint({ noun: agentNoun.lower })
    : m.settings_agents_env_var_dialog_value_hint({ nounPlural: agentNoun.lowerPlural });

  const dirty = value.length > 0 || normalizedKey !== (currentKey ?? "");
  const canSave = dirty && nameError === null && valueError === null && !pending;

  const save = () => {
    if (canSave) onSave({ key: normalizedKey, ...(value ? { replacementValue: value } : {}) });
  };

  return (
    <>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button disabled={pending} onPress={onClose}>
          {m.common_actions_cancel()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          variant={canSave ? "prominent" : "plain"}
          tintColor={canSave ? theme.brand : theme.tertiary}
          disabled={!canSave}
          accessibilityLabel={m.settings_agents_env_var_dialog_save()}
          onPress={save}
        >
          {m.common_actions_save()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <SettingsField
        testID="agentVariableNameInput"
        clearButtonMode="while-editing"
        label={m.settings_agents_env_var_dialog_name_label()}
        description={m.settings_agents_env_var_dialog_name_hint()}
        error={normalizedKey ? (nameError ?? undefined) : undefined}
        value={key}
        onChangeText={setKey}
        placeholder={m.settings_agents_env_var_dialog_name_placeholder()}
        autoCapitalize="characters"
        autoComplete="off"
        textContentType="none"
        autoCorrect={false}
        autoFocus={creating}
        editable={!pending}
      />
      <SettingsField
        testID="agentVariableValueInput"
        clearButtonMode="while-editing"
        label={valueLabel}
        description={creating ? valueHint : m.settings_agents_env_var_dialog_keep_value_hint()}
        error={value ? (valueError ?? undefined) : undefined}
        value={value}
        onChangeText={setValue}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="off"
        textContentType="oneTimeCode"
        autoCorrect={false}
        editable={!pending}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      {failure ? <Text className="mx-4 mt-3 text-destructive text-sm">{failure}</Text> : null}
    </>
  );
};
