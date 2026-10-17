import { m } from "@reintersect/copy/messages";
import { useLocalSearchParams } from "expo-router";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import {
  inviteTargetOf,
  parseMembersFilter,
  wantsInviteSheet,
} from "@/components/settings/members/membersFilters";
import { WorkspaceMembersScreen } from "@/components/settings/members/WorkspaceMembersScreen";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";

export default function MembersSettingsScreen() {
  const params = useLocalSearchParams<{
    filter?: string;
    invite?: string;
    landing?: string;
    circle?: string;
  }>();
  const { me, isAdminOrOwner } = useMe();

  if (me === undefined) return null;
  if (!isAdminOrOwner) {
    return (
      <SettingsScaffold testID="settingsMembersScreen" title={m.common_labels_members()}>
        <GroupedMessage>
          {m.mobile_settings_members_only_workspace_admins_can_manage()}
        </GroupedMessage>
      </SettingsScaffold>
    );
  }

  return (
    <WorkspaceMembersScreen
      initialFilter={parseMembersFilter(params.filter)}
      inviteOnOpen={wantsInviteSheet(params.invite)}
      inviteTarget={inviteTargetOf(params)}
    />
  );
}
