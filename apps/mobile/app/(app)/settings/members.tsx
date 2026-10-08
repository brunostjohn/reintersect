import type { QueryResultType } from "@reintersect/database/zero";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { Stack, useRouter } from "expo-router";
import { UserPlus } from "lucide-react-native";
import { useState } from "react";
import { ListError } from "@/components/ListError";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import { MemberRow } from "@/components/settings/MemberRow";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsRowSkeleton } from "@/components/settings/SettingsRowSkeleton";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useMe } from "@/hooks/useMe";
import { confirmDestructive } from "@/lib/confirm";
import { compareMembers, memberDisplayName } from "@/lib/people";
import { runMutation } from "@/lib/runMutation";

const SEARCH_DEBOUNCE_MS = 200;
const AVATAR_COLUMN = 36;

type OrgMemberRow = QueryResultType<typeof queries.orgs.orgMembers>[number];

export default function MembersSettingsScreen() {
  const [search, setSearch] = useState("");
  const [retry, setRetry] = useState(0);
  const { isAdminOrOwner } = useMe();

  return (
    <SettingsScaffold
      testID="settingsMembersScreen"
      title={m.common_labels_members()}
      resetScrollOn={search}
      searchField={isAdminOrOwner}
    >
      {isAdminOrOwner ? (
        <>
          <Stack.SearchBar
            hideNavigationBar={false}
            placeholder={m.mobile_settings_members_filter_members()}
            autoCapitalize="none"
            hideWhenScrolling={false}
            onChangeText={(event) => setSearch(event.nativeEvent.text)}
            onCancelButtonPress={() => setSearch("")}
          />
          <MembersGroup
            key={retry}
            search={search}
            onRetry={() => setRetry((attempt) => attempt + 1)}
          />
        </>
      ) : (
        <GroupedMessage>
          {m.mobile_settings_members_only_workspace_admins_can_manage()}
        </GroupedMessage>
      )}
    </SettingsScaffold>
  );
}

interface MembersGroupProps {
  search: string;
  onRetry: () => void;
}

const MembersGroup = ({ search, onRetry }: MembersGroupProps) => {
  const z = useZero();
  const router = useRouter();
  const { me } = useMe();
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const [members, details] = useQuery(
    queries.orgs.orgMembers({ search: debouncedSearch.trim() || undefined }),
  );

  const sortedMembers = [...(members ?? []).filter((row) => row.user)].sort(
    compareMembers({ memberId: (row) => row.id, myMemberId: me?.id, user: (row) => row.user }),
  );
  const isLoading = sortedMembers.length === 0 && details.type === "unknown";
  const isEmpty = details.type === "complete" && sortedMembers.length === 0;

  const menuFor = (row: OrgMemberRow): NativeDropdownItem[] => {
    if (row.id === me?.id || row.role === "owner") return [];
    const name = memberDisplayName(row.user);
    const roleItem: NativeDropdownItem =
      row.role === "admin"
        ? {
            label: m.mobile_settings_members_make_member(),
            onPress: () =>
              runMutation(
                z.mutate(mutators.org.setMemberRole({ memberId: row.id, role: "member" })),
              ),
            icon: "user",
          }
        : {
            label: m.mobile_settings_members_make_admin(),
            onPress: () =>
              runMutation(
                z.mutate(mutators.org.setMemberRole({ memberId: row.id, role: "admin" })),
              ),
            icon: "shield",
          };

    return [
      roleItem,
      {
        destructive: true,
        label: m.common_actions_remove(),
        onPress: () =>
          confirmDestructive({
            confirmLabel: m.common_actions_remove(),
            message: m.mobile_settings_members_this_action_cannot_be_undone(),
            onConfirm: () => runMutation(z.mutate(mutators.org.removeMember({ memberId: row.id }))),
            title: m.mobile_remove_workspace_member_title({ name }),
          }),
        icon: "user-minus",
      },
    ];
  };

  return (
    <InsetGroup className="mt-6">
      <SettingsItem
        testID="settingsMembersInviteRow"
        title={m.common_labels_invite_people()}
        tone="label"
        leading={<Icon icon={UserPlus} size={16} tone="label" />}
        leadingWidth={AVATAR_COLUMN}
        separator
        size="regular"
        onPress={() => router.push("/settings/invites")}
      />
      {isLoading ? (
        <>
          <SettingsRowSkeleton />
          <SettingsRowSkeleton />
          <SettingsRowSkeleton />
        </>
      ) : null}
      {details.type === "error" ? (
        <ListError
          message={m.common_feedback_check_connection_then_try_again()}
          action={{ label: m.common_actions_retry(), onPress: onRetry }}
        />
      ) : null}
      {isEmpty ? (
        <Text className="px-4 py-3.5 text-[15px] text-muted-foreground leading-5">
          {m.common_feedback_no_results()}
        </Text>
      ) : null}
      {sortedMembers.map((row, index) => (
        <MemberRow
          key={row.id}
          testID={`settingsMemberRow-${row.id}`}
          memberId={row.id}
          name={memberDisplayName(row.user)}
          email={row.user?.email}
          role={row.role}
          isMe={row.id === me?.id}
          menuItems={menuFor(row)}
          separator={index < sortedMembers.length - 1}
        />
      ))}
    </InsetGroup>
  );
};
