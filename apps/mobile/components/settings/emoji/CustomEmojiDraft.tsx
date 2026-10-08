import type { ImagePickerAsset } from "expo-image-picker";
import type { CustomEmojiNameIssue } from "@/components/settings/emoji/types";
import { m } from "@reintersect/copy/messages";
import { CUSTOM_EMOJI_MEANING_MAX_LENGTH } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { Image } from "expo-image";
import { ImageUp, Plus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FormField } from "@/components/native/FormField";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { TextField } from "@/components/native/TextField";
import { normalizedEmojiName } from "@/components/settings/emoji/customEmojiName";
import { pickEmojiImage } from "@/components/settings/emoji/pickEmojiImage";
import { useCreateCustomEmoji } from "@/components/settings/emoji/useCreateCustomEmoji";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { SettingsItem } from "@/components/settings/SettingsItem";

const PREVIEW_SIZE = 40;

export interface CustomEmojiDraftProps {
  teamId: string | null;
  audience: string;
  nameIssue: CustomEmojiNameIssue;
}

const ColonAffix = () => (
  <Text importantForAccessibility="no" className="font-sans text-[16px] text-muted-foreground">
    :
  </Text>
);

export const CustomEmojiDraft = ({ teamId, audience, nameIssue }: CustomEmojiDraftProps) => {
  const [asset, setAsset] = useState<ImagePickerAsset | null>(null);
  const [name, setName] = useState("");
  const [meaning, setMeaning] = useState("");
  const create = useCreateCustomEmoji(teamId);
  const busy = create.isPending;
  const issue = name.trim().length > 0 ? nameIssue(name) : null;
  const valid = asset !== null && name.trim().length > 0 && issue === null && !busy;
  const footer = `${audience} ${m.mobile_emoji_image_formats_hint()}`;

  const choose = async () => {
    const next = await pickEmojiImage();
    if (next) setAsset(next);
  };

  const discard = () => {
    setAsset(null);
    setName("");
    setMeaning("");
  };

  const submit = async () => {
    if (!(valid && asset)) return;
    const created = await create.submit({ asset, meaning, name: normalizedEmojiName(name) });
    if (created) discard();
  };

  if (asset === null) {
    return (
      <InsetGroup>
        <SettingsItem
          testID="customEmojiAddRow"
          title={m.common_actions_add_emoji()}
          tone="label"
          leading={<Icon icon={Plus} size={16} tone="label" />}
          separator={false}
          onPress={() => void choose()}
        />
      </InsetGroup>
    );
  }

  return (
    <>
      <FormField label={m.settings_workspace_emoji_add_image_legend()} helper={footer}>
        <Pressable
          disabled={busy}
          onPress={() => void choose()}
          accessibilityRole="button"
          accessibilityLabel={m.settings_workspace_emoji_add_choose_another_image()}
          className="min-h-[60px] flex-row items-center gap-3 rounded-xl border border-border px-3 active:bg-muted"
          style={{ borderCurve: "continuous" }}
        >
          <Image
            source={{ uri: asset.uri }}
            contentFit="contain"
            style={{ height: PREVIEW_SIZE, width: PREVIEW_SIZE }}
          />
          <Text className="min-w-0 flex-1 font-medium text-[15px] text-foreground leading-5">
            {m.settings_workspace_emoji_add_choose_another_image()}
          </Text>
          <Icon icon={ImageUp} size={16} tone="label" />
        </Pressable>
      </FormField>
      <FormField label={m.common_forms_name()} error={issue ?? undefined}>
        <TextField
          testID="customEmojiNameInput"
          prefix=":"
          trailing={<ColonAffix />}
          invalid={issue !== null}
          value={name}
          onChangeText={setName}
          placeholder={m.settings_workspace_emoji_add_name_placeholder()}
          accessibilityLabel={m.common_forms_name()}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
        />
      </FormField>
      <FormField label={m.settings_workspace_emoji_add_meaning_label()}>
        <TextField
          testID="customEmojiMeaningInput"
          value={meaning}
          onChangeText={setMeaning}
          placeholder={m.settings_workspace_emoji_meaning_placeholder()}
          accessibilityLabel={m.settings_workspace_emoji_add_meaning_label()}
          maxLength={CUSTOM_EMOJI_MEANING_MAX_LENGTH}
          editable={!busy}
        />
      </FormField>
      <View className="mx-4 mt-6 flex-row justify-end gap-2">
        <SettingsButton label={m.common_actions_cancel()} disabled={busy} onPress={discard} />
        <SettingsButton
          testID="customEmojiSubmitRow"
          label={busy ? m.settings_workspace_emoji_add_submitting() : m.common_actions_add()}
          variant="default"
          disabled={!valid}
          onPress={() => void submit()}
        />
      </View>
    </>
  );
};
