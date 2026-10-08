import { m } from "@reintersect/copy/messages";
import { CustomEmojiManager } from "@/components/settings/emoji/CustomEmojiManager";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";

export default function WorkspaceEmojiSettingsScreen() {
  const { isAdminOrOwner } = useMe();

  return (
    <SettingsScaffold title={m.common_labels_emoji()} testID="workspaceEmojiSettingsScreen">
      <CustomEmojiManager teamId={null} canManage={isAdminOrOwner} />
    </SettingsScaffold>
  );
}
