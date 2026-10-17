import { m } from "@reintersect/copy/messages";
import { CustomEmojiManager } from "@/components/settings/emoji/CustomEmojiManager";
import { useMe } from "@/hooks/useMe";

export default function WorkspaceEmojiSettingsScreen() {
  const { isAdminOrOwner } = useMe();

  return (
    <CustomEmojiManager
      title={m.common_labels_emoji()}
      testID="workspaceEmojiSettingsScreen"
      teamId={null}
      canManage={isAdminOrOwner}
    />
  );
}
