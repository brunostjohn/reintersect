import type {
  CustomEmoji,
  CustomEmojiEditMode,
  CustomEmojiNameIssue,
} from "@/components/settings/emoji/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { CUSTOM_EMOJI_MEANING_MAX_LENGTH } from "@reintersect/effect/schema";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { CustomEmojiInlineField } from "@/components/settings/emoji/CustomEmojiInlineField";
import { customEmojiMenuItems } from "@/components/settings/emoji/customEmojiMenu";
import { normalizedEmojiName } from "@/components/settings/emoji/customEmojiName";
import { useCustomEmojiActions } from "@/components/settings/emoji/useCustomEmojiActions";
import { GroupedSeparator } from "@/components/settings/GroupedRows";
import { entityImageUri, LARGE_EMOJI_RUNG } from "@/lib/apolloCdn";
import { memberFullName } from "@/lib/people";

const IMAGE_SIZE = 28;

export interface CustomEmojiRowProps {
  emoji: CustomEmoji;
  manageable: boolean;
  editMode: CustomEmojiEditMode | null;
  nameIssue: CustomEmojiNameIssue;
  separator: boolean;
  onEdit: (mode: CustomEmojiEditMode) => void;
  onDone: () => void;
}

const useSubtitle = (emoji: CustomEmoji) => {
  const [person] = useQuery(
    emoji.addedByMemberId !== null && queries.people.person({ memberId: emoji.addedByMemberId }),
  );
  const addedByName = memberFullName(person?.user);
  const addedByLine = addedByName ? `${m.common_labels_added_by()} ${addedByName}` : "";
  const aliasLine = emoji.aliases.map((alias) => `:${alias.name}:`).join(" ");
  return [emoji.meaning || addedByLine, aliasLine].filter(Boolean).join(" · ");
};

export const CustomEmojiRow = ({
  emoji,
  manageable,
  editMode,
  nameIssue,
  separator,
  onEdit,
  onDone,
}: CustomEmojiRowProps) => {
  const actions = useCustomEmojiActions(emoji);
  const subtitle = useSubtitle(emoji);
  const shortcode = `:${emoji.name}:`;
  const imageUri = entityImageUri({
    image: emoji.image,
    imageTransformedAt: emoji.imageTransformedAt,
    context: "emoji",
    width: LARGE_EMOJI_RUNG,
  });

  const saveName = (value: string) => {
    const next = normalizedEmojiName(value);
    if (next !== emoji.name && nameIssue(next, emoji.id) === null) actions.rename(next);
    onDone();
  };

  const saveMeaning = (value: string) => {
    const next = value.trim() || null;
    if (next !== (emoji.meaning ?? null)) actions.setMeaning(next);
    onDone();
  };

  const saveAlias = (value: string) => {
    const next = normalizedEmojiName(value);
    if (next.length > 0 && nameIssue(next) === null) actions.addAlias(next);
    onDone();
  };

  const body = (
    <View
      testID={`customEmojiRow-${emoji.id}`}
      accessibilityLabel={subtitle ? `${shortcode}, ${subtitle}` : shortcode}
      className="min-h-14 flex-row items-center gap-3 px-4"
    >
      <RemoteImage
        source={{ uri: imageUri }}
        recyclingKey={imageUri}
        contentFit="contain"
        style={{ height: IMAGE_SIZE, width: IMAGE_SIZE }}
      />
      <View className="min-w-0 flex-1 py-3">
        {editMode === "rename" ? (
          <CustomEmojiInlineField
            shortcode
            initialValue={emoji.name}
            accessibilityLabel={m.settings_workspace_emoji_rename_input_label({ shortcode })}
            issueFor={(value) => nameIssue(value, emoji.id)}
            onSave={saveName}
            onCancel={onDone}
          />
        ) : (
          <Text className="font-medium text-sm" numberOfLines={1}>
            {shortcode}
          </Text>
        )}
        {editMode === "meaning" ? (
          <CustomEmojiInlineField
            initialValue={emoji.meaning ?? ""}
            placeholder={m.settings_workspace_emoji_meaning_placeholder()}
            accessibilityLabel={m.settings_workspace_emoji_meaning_input_label({ shortcode })}
            maxLength={CUSTOM_EMOJI_MEANING_MAX_LENGTH}
            onSave={saveMeaning}
            onCancel={onDone}
          />
        ) : null}
        {editMode !== "meaning" && subtitle ? (
          <Text
            className="mt-px text-[13px] text-muted-foreground leading-[18px]"
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        ) : null}
        {editMode === "alias" ? (
          <CustomEmojiInlineField
            shortcode
            initialValue=""
            placeholder={m.settings_workspace_emoji_add_name_placeholder()}
            accessibilityLabel={m.settings_workspace_emoji_alias_input_label({ shortcode })}
            issueFor={(value) => nameIssue(value)}
            onSave={saveAlias}
            onCancel={onDone}
          />
        ) : null}
      </View>
      {separator ? <GroupedSeparator /> : null}
    </View>
  );

  if (editMode !== null) return body;

  return (
    <NativeDropdown
      items={customEmojiMenuItems({ actions, emoji, manageable, onEdit })}
      label={shortcode}
    >
      {body}
    </NativeDropdown>
  );
};
