import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import type { CustomEmoji, CustomEmojiEditMode } from "@/components/settings/emoji/types";
import type { useCustomEmojiActions } from "@/components/settings/emoji/useCustomEmojiActions";
import { m } from "@reintersect/copy/messages";
import { CUSTOM_EMOJI_ALIAS_LIMIT } from "@reintersect/effect/schema";

export interface CustomEmojiMenuOptions {
  emoji: CustomEmoji;
  manageable: boolean;
  actions: ReturnType<typeof useCustomEmojiActions>;
  onEdit: (mode: CustomEmojiEditMode) => void;
}

export const customEmojiMenuItems = ({
  emoji,
  manageable,
  actions,
  onEdit,
}: CustomEmojiMenuOptions): NativeDropdownItem[] => {
  const copyItem: NativeDropdownItem = {
    label: m.common_actions_copy_shortcode({ shortcode: `:${emoji.name}:` }),
    onPress: actions.copyShortcode,
    icon: "copy",
  };

  if (!manageable) return [copyItem];

  const aliasItems: NativeDropdownItem[] = emoji.aliases.map((alias) => ({
    label: m.settings_workspace_emoji_alias_remove_label({ shortcode: `:${alias.name}:` }),
    onPress: () => actions.removeAlias(alias.name),
    icon: "x",
  }));
  const addAliasItem: NativeDropdownItem = {
    label: m.settings_workspace_emoji_add_alias(),
    onPress: () => onEdit("alias"),
    icon: "tag",
  };

  return [
    copyItem,
    { label: m.common_actions_rename(), onPress: () => onEdit("rename"), icon: "pencil" },
    {
      label: m.settings_workspace_emoji_edit_meaning(),
      onPress: () => onEdit("meaning"),
      icon: "message-square-text",
    },
    ...(emoji.aliases.length < CUSTOM_EMOJI_ALIAS_LIMIT ? [addAliasItem] : []),
    ...aliasItems,
    {
      destructive: true,
      label: m.common_actions_remove(),
      onPress: actions.remove,
      icon: "trash",
    },
  ];
};
