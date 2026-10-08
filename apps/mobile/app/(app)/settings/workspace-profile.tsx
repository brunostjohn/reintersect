import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { SettingsField } from "@/components/settings/SettingsField";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useDraftField } from "@/hooks/useDraftField";
import { useMe } from "@/hooks/useMe";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

export default function WorkspaceProfileSettingsScreen() {
  const z = useZero();
  const { me } = useMe();
  const subtitle = useDraftField(me?.subtitle);

  const save = async () => {
    if (!subtitle.dirty) return;
    const submitted = subtitle.value.trim();
    try {
      const result = z.mutate(mutators.member.updateProfile({ subtitle: submitted }));
      runMutation(result, { silent: true });
      const settled = await result.server;
      if (settled.type === "error") {
        showToast({ kind: "error", title: m.common_feedback_please_try_again() });
        return;
      }
      subtitle.acknowledge(submitted);
    } catch {
      showToast({ kind: "error", title: m.common_feedback_please_try_again() });
    }
  };

  return (
    <SettingsScaffold
      testID="settingsWorkspaceProfileScreen"
      title={m.settings_user_nav_workspace_profile()}
    >
      <SettingsField
        testID="settingsSubtitleInput"
        label={m.settings_user_workspace_profile_subtitle()}
        description={m.settings_user_workspace_profile_subtitle_description()}
        value={subtitle.value}
        onChangeText={subtitle.onChange}
        onEndEditing={() => {
          void save();
        }}
        placeholder={m.settings_user_workspace_profile_subtitle()}
        autoCapitalize="sentences"
        returnKeyType="done"
      />
    </SettingsScaffold>
  );
}
