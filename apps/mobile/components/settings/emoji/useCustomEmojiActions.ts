import type { CustomEmoji } from "@/components/settings/emoji/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import * as Clipboard from "expo-clipboard";
import { confirmDestructive } from "@/lib/confirm";
import { haptics } from "@/lib/haptics";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

export const useCustomEmojiActions = (emoji: CustomEmoji) => {
  const z = useZero();
  const shortcode = `:${emoji.name}:`;

  return {
    addAlias: (name: string) =>
      runMutation(
        z.mutate(mutators.customEmoji.addAlias({ aliasId: createId(), id: emoji.id, name })),
        { title: m.settings_workspace_emoji_alias_add_failed() },
      ),
    copyShortcode: () =>
      void Clipboard.setStringAsync(shortcode).then(
        () => haptics.success(),
        () => showToast({ kind: "error", title: m.settings_workspace_emoji_copy_failed() }),
      ),
    remove: () =>
      confirmDestructive({
        confirmLabel: m.settings_workspace_emoji_remove_confirm(),
        message: m.settings_workspace_emoji_remove_description(),
        onConfirm: () =>
          runMutation(z.mutate(mutators.customEmoji.remove({ id: emoji.id })), {
            title: m.settings_workspace_emoji_remove_failed(),
          }),
        title: `${m.settings_workspace_emoji_remove_title_prefix()} ${shortcode}${m.settings_workspace_emoji_remove_title_suffix()}`,
      }),
    removeAlias: (name: string) =>
      runMutation(z.mutate(mutators.customEmoji.removeAlias({ id: emoji.id, name })), {
        title: m.settings_workspace_emoji_alias_remove_failed(),
      }),
    rename: (name: string) =>
      runMutation(z.mutate(mutators.customEmoji.rename({ id: emoji.id, name })), {
        title: m.settings_workspace_emoji_rename_failed(),
      }),
    setMeaning: (meaning: string | null) =>
      runMutation(z.mutate(mutators.customEmoji.setMeaning({ id: emoji.id, meaning })), {
        title: m.settings_workspace_emoji_meaning_save_failed(),
      }),
  };
};
