import type { MutatorResult } from "@reintersect/database/zero";
import type { CustomEmoji } from "@/components/settings/emoji/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import * as Clipboard from "expo-clipboard";
import { confirmDestructive } from "@/lib/confirm";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

const commit = async (result: MutatorResult, title: string) => {
  runMutation(result, { silent: true });
  try {
    const settled = await result.server;
    if (settled.type === "success") return;
  } catch {
    showToast({ kind: "error", title });
    return;
  }
  showToast({ kind: "error", title });
};

export const useCustomEmojiActions = (emoji: CustomEmoji) => {
  const z = useZero();
  const shortcode = `:${emoji.name}:`;

  return {
    addAlias: (name: string) =>
      void commit(
        z.mutate(mutators.customEmoji.addAlias({ aliasId: createId(), id: emoji.id, name })),
        m.settings_workspace_emoji_alias_add_failed(),
      ),
    copyShortcode: () =>
      void Clipboard.setStringAsync(shortcode).then(
        () => showToast({ kind: "success", title: m.common_status_copied() }),
        () => showToast({ kind: "error", title: m.settings_workspace_emoji_copy_failed() }),
      ),
    remove: () =>
      confirmDestructive({
        confirmLabel: m.settings_workspace_emoji_remove_confirm(),
        message: m.settings_workspace_emoji_remove_description(),
        onConfirm: () =>
          void commit(
            z.mutate(mutators.customEmoji.remove({ id: emoji.id })),
            m.settings_workspace_emoji_remove_failed(),
          ),
        title: `${m.settings_workspace_emoji_remove_title_prefix()} ${shortcode}${m.settings_workspace_emoji_remove_title_suffix()}`,
      }),
    removeAlias: (name: string) =>
      void commit(
        z.mutate(mutators.customEmoji.removeAlias({ id: emoji.id, name })),
        m.settings_workspace_emoji_alias_remove_failed(),
      ),
    rename: (name: string) =>
      void commit(
        z.mutate(mutators.customEmoji.rename({ id: emoji.id, name })),
        m.settings_workspace_emoji_rename_failed(),
      ),
    setMeaning: (meaning: string | null) =>
      void commit(
        z.mutate(mutators.customEmoji.setMeaning({ id: emoji.id, meaning })),
        m.settings_workspace_emoji_meaning_save_failed(),
      ),
  };
};
