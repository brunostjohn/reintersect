import type { CircleAppStreamEditor } from "@/components/circles/settings/CircleAppStreamEditor";
import { m } from "@reintersect/copy/messages";
import { Image } from "expo-image";
import { ImageUp } from "lucide-react-native";
import { ScrollView, View } from "react-native";
import { CIRCLE_APP_NAME_MAX_LENGTH } from "@/components/circles/settings/CircleAppStreamEditor";
import { FormField } from "@/components/native/FormField";
import { NativeSheet } from "@/components/native/NativeSheet";
import { TextField } from "@/components/native/TextField";
import { RadioGroup } from "@/components/settings/RadioGroup";
import { SettingsButton } from "@/components/settings/SettingsButton";

const AVATAR_SIZE = 40;

const DELIVERY_OPTIONS = [
  {
    value: "digest",
    title: m.settings_circle_apps_delivery_digest(),
    description: m.settings_circle_apps_delivery_digest_description(),
  },
  {
    value: "instant",
    title: m.settings_circle_apps_delivery_instant(),
    description: m.settings_circle_apps_delivery_instant_description(),
  },
] as const;

export interface CircleAppStreamFormProps {
  editor: CircleAppStreamEditor;
  visible: boolean;
  onClose: () => void;
  onSave: () => void;
}

export const CircleAppStreamForm = ({
  editor,
  visible,
  onClose,
  onSave,
}: CircleAppStreamFormProps) => {
  const canSubmit = !editor.pending && editor.name.trim().length > 0;
  const confirmLabel = editor.editing
    ? m.settings_circle_apps_form_save()
    : m.settings_circle_apps_form_create();

  return (
    <NativeSheet
      visible={visible}
      title={editor.editing ? m.common_actions_edit() : m.settings_circle_apps_create_title()}
      onClose={onClose}
      dismissible={!editor.pending}
      cancel={{
        disabled: editor.pending,
        label: m.common_actions_cancel(),
        onPress: onClose,
        testID: "circleAppSheetCancel",
      }}
      confirm={{
        disabled: !canSubmit,
        label: confirmLabel,
        onPress: onSave,
        testID: "circleAppSubmitButton",
      }}
    >
      <ScrollView
        testID="circleAppSheet"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        contentContainerClassName="pb-10"
      >
        <FormField
          label={m.common_forms_name()}
          helper={m.settings_circle_apps_form_name_description()}
        >
          <TextField
            testID="circleAppNameInput"
            value={editor.name}
            onChangeText={editor.setName}
            placeholder={m.settings_circle_apps_form_name_placeholder()}
            accessibilityLabel={m.common_forms_name()}
            maxLength={CIRCLE_APP_NAME_MAX_LENGTH}
            editable={!editor.pending}
            returnKeyType="done"
          />
        </FormField>
        <FormField label={m.settings_circle_apps_avatar_label()}>
          <View className="flex-row items-center gap-3">
            {editor.avatarAsset ? (
              <Image
                source={{ uri: editor.avatarAsset.uri }}
                style={{ borderRadius: 10, height: AVATAR_SIZE, width: AVATAR_SIZE }}
              />
            ) : null}
            <SettingsButton
              testID="circleAppAvatarButton"
              label={m.settings_circle_apps_avatar_upload()}
              icon={ImageUp}
              disabled={editor.pending}
              onPress={() => {
                void editor.pickAvatar();
              }}
            />
          </View>
        </FormField>
        <FormField label={m.settings_circle_apps_delivery_label()}>
          <RadioGroup
            testID="circleAppDeliveryPicker"
            options={DELIVERY_OPTIONS}
            value={editor.delivery}
            onChange={editor.setDelivery}
            disabled={editor.pending}
          />
        </FormField>
      </ScrollView>
    </NativeSheet>
  );
};
