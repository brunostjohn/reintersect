import type { JSONContent } from "@tiptap/core";
import type { ChatMessage, DMContextValue } from "@/components/dms/dmContext";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { getMessagePermalink } from "@reintersect/effect/schema";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { useEditContentSheet } from "@/components/EditContentSheet";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { confirmDestructive } from "@/lib/confirm";
import { DASHBOARD_URL } from "@/lib/constants";
import { haptics } from "@/lib/haptics";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

interface UseMessageMenuOptions {
  myMemberId: string;
  partnerId: string;
  toggleReaction: DMContextValue["toggleReaction"];
}

export const useMessageMenu = ({
  myMemberId,
  partnerId,
  toggleReaction,
}: UseMessageMenuOptions) => {
  const z = useZero();
  const editSheet = useEditContentSheet();
  const { pickEmoji } = useEmojiPicker();

  const addReaction = (message: ChatMessage) =>
    pickEmoji((native) => {
      const alreadyReacted = message.reactions.some(
        (reaction) => reaction.memberId === myMemberId && reaction.emoji === native,
      );
      if (alreadyReacted) return;
      toggleReaction(message, native, false);
    });

  const copyText = (text: string) =>
    Clipboard.setStringAsync(text).then(haptics.success).catch(captureException);

  const copyLink = (message: ChatMessage) =>
    Clipboard.setStringAsync(
      getMessagePermalink({ messageId: message.id, origin: DASHBOARD_URL, personId: partnerId }),
    )
      .then(() => showToast({ kind: "success", title: m.common_status_link_copied() }))
      .catch(captureException);

  const editMessage = (message: ChatMessage) =>
    editSheet.present({
      content: message.content as JSONContent,
      heading: m.dms_edit_message(),
      onSave: async ({ content }) => {
        const { client, server } = z.mutate(mutators.message.edit({ content, id: message.id }));
        const clientResult = await client;
        if (clientResult.type === "error") throw new Error(clientResult.error.message);
        const serverResult = await server;
        if (serverResult.type === "error") throw new Error(serverResult.error.message);
      },
      placeholder: m.mobile_dm_usemessageactions_edit_message(),
      webPath: `/people/${partnerId}`,
    });

  const deleteMessage = (message: ChatMessage) =>
    confirmDestructive({
      confirmLabel: m.common_actions_delete(),
      message: m.mobile_dm_usemessageactions_this_can_t_be_undone(),
      onConfirm: () => runMutation(z.mutate(mutators.message.delete({ id: message.id }))),
      title: m.mobile_dm_usemessageactions_delete_message(),
    });

  return (message: ChatMessage): NativeContextMenuItem[] => {
    const text = plainTextFromContent(message.content as JSONContent);
    const own = message.fromMemberId === myMemberId;

    const reactItem: NativeContextMenuItem = {
      label: m.common_actions_add_reaction(),
      onPress: () => addReaction(message),
      icon: "smile",
    };
    const copyTextItems: NativeContextMenuItem[] =
      text.trim().length > 0
        ? [{ label: m.dms_copy_text(), onPress: () => void copyText(text), icon: "copy" }]
        : [];
    const linkItem: NativeContextMenuItem = {
      label: m.dms_copy_link(),
      onPress: () => void copyLink(message),
      icon: "link",
    };
    const ownItems: NativeContextMenuItem[] = own
      ? [
          { label: m.dms_edit_message(), onPress: () => editMessage(message), icon: "pencil" },
          {
            inline: true,
            label: "",
            submenu: [
              {
                destructive: true,
                label: m.dms_delete_title(),
                onPress: () => deleteMessage(message),
                icon: "trash-2",
              },
            ],
          },
        ]
      : [];

    return [reactItem, ...copyTextItems, linkItem, ...ownItems];
  };
};
